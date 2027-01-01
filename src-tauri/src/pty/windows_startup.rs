//! Overlap the Windows PowerShell engine's cold start with WebView2. A shell is
//! anonymous and idle until an ordinary, fully prepared PTY request claims it.
//! A plain prompt can start in its saved local folder. Agents wait in the system
//! folder until their launch environment and command have been prepared.

use super::{startup_cursor::StartupCursor, windows_lifecycle::ProcessJob, *};
use rusqlite::{Connection, OpenFlags};
use std::fs::File;
use std::io::{self, Cursor};
use std::os::windows::io::{AsRawHandle, FromRawHandle};
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::Duration;
use tauri::Manager;
use windows::core::HSTRING;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::Storage::FileSystem::{FILE_FLAG_FIRST_PIPE_INSTANCE, PIPE_ACCESS_OUTBOUND};
use windows::Win32::System::Pipes::{
    CreateNamedPipeW, GetNamedPipeClientProcessId, PIPE_NOWAIT, PIPE_REJECT_REMOTE_CLIENTS,
};
use windows::Win32::System::SystemInformation::GetSystemDirectoryW;

const CAPACITY: u32 = 4;
const MAX_FRAME: usize = 65536;
const SHELL: &str = "powershell.exe";

#[derive(Clone, Default)]
struct Pool(Arc<Mutex<Vec<IdleShell>>>);

pub(crate) fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("startup-shells")
        .setup(|app, _| {
            let Ok(directory) = crate::platform::app_data_dir(app) else {
                return Ok(());
            };
            let pool = Pool::default();
            app.manage(pool.clone());
            thread::spawn(move || {
                let root = crate::storage::read_location_pointer(&directory).unwrap_or(directory);
                let targets = grid_targets(&root.join("agentdock.db")).unwrap_or_default();
                if targets.len() < 2 {
                    return;
                }
                let Some(executable) = system_powershell() else {
                    return;
                };
                for folder in targets {
                    if let Ok(shell) = IdleShell::open(&executable, folder) {
                        lock_recovering(&pool.0).push(shell);
                    }
                }
                thread::sleep(Duration::from_secs(5));
                // Reap unused jobs off the UI thread and outside the pool lock.
                let unused = std::mem::take(&mut *lock_recovering(&pool.0));
                drop(unused);
            });
            Ok(())
        })
        .build()
}

// Read only a hint, never create or migrate the live workspace database here.
// A missing, busy or old database simply uses normal terminal startup.
fn grid_targets(path: &Path) -> rusqlite::Result<Vec<Option<String>>> {
    let db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    db.busy_timeout(Duration::ZERO)?;
    let mut statement = db.prepare(
        "WITH first_workspace AS (
             SELECT layout_json AS w FROM workspaces
             ORDER BY coalesce(json_extract(layout_json, '$.sortOrder'), 0), created_at LIMIT 1
         )
         SELECT CASE WHEN json_extract(t.value, '$.agentType') = 'shell'
                     THEN json_extract(t.value, '$.workingDirectory') END
         FROM first_workspace, json_each(w, '$.terminals') t
         WHERE json_extract(w, '$.layout') = 'grid'
           AND t.key < json_extract(w, '$.gridRows') * json_extract(w, '$.gridColumns')
           AND json_extract(t.value, '$.commonActionId') IS NULL
           AND NOT coalesce(json_extract(t.value, '$.accountLogin'), 0)
           AND lower(coalesce(json_extract(t.value, '$.shell'), '')) IN ('', 'powershell.exe')
         LIMIT ?1",
    )?;
    let rows = statement.query_map([CAPACITY], |row| row.get(0))?;
    rows.collect()
}

// Only plain, no-profile shells on a local fixed drive can enter their
// directory early. No workspace code or saved command is supplied at spawn.
fn local_folder(path: &str) -> bool {
    use windows::Win32::Storage::FileSystem::GetDriveTypeW;
    let bytes = path.as_bytes();
    if bytes.len() < 3
        || !bytes[0].is_ascii_alphabetic()
        || bytes[1] != b':'
        || !matches!(bytes[2], b'\\' | b'/')
        || path.contains('\0')
    {
        return false;
    }
    let root = HSTRING::from(format!("{}:\\", bytes[0] as char));
    // SAFETY: the drive root is a NUL-terminated, absolute drive path.
    const DRIVE_FIXED: u32 = 3;
    (unsafe { GetDriveTypeW(&root) } == DRIVE_FIXED) && Path::new(path).is_dir()
}

fn system_powershell() -> Option<PathBuf> {
    let mut buffer = [0; 260];
    // SAFETY: the Windows API receives the length of the writable buffer.
    let len = unsafe { GetSystemDirectoryW(Some(&mut buffer)) } as usize;
    if len == 0 || len >= buffer.len() {
        return None;
    }
    let dir = PathBuf::from(String::from_utf16(&buffer[..len]).ok()?);
    let path = dir.join(r"WindowsPowerShell\v1.0\powershell.exe");
    path.is_file().then_some(path)
}

fn compatible(command: &CommandBuilder, request: &TerminalStartRequest) -> bool {
    if request.account_login
        || !request.environment.is_empty()
        || !command.get_argv()[0].eq_ignore_ascii_case(std::ffi::OsStr::new(SHELL))
        || !Path::new(&request.working_directory).is_absolute()
        || !Path::new(&request.working_directory).is_dir()
    {
        return false;
    }
    // Honor custom launchers and shells whose startup needs a modified environment.
    let Some(path) = command.get_env("PATH") else {
        return false;
    };
    let first = std::env::split_paths(path)
        .map(|p| p.join(SHELL))
        .find(|p| p.is_file());
    let (Some(first), Some(system)) = (first, system_powershell()) else {
        return false;
    };
    first.as_os_str().eq_ignore_ascii_case(system.as_os_str())
        && !command.iter_extra_env_as_str().any(|(key, _)| {
            matches!(
                key.to_ascii_uppercase().as_str(),
                "PSMODULEPATH" | "USERPROFILE" | "APPDATA" | "LOCALAPPDATA" | "SYSTEMROOT"
            )
        })
}

pub(super) fn take(
    app: &AppHandle,
    request: &TerminalStartRequest,
    command: &CommandBuilder,
    hidden: Option<&str>,
    size: PtySize,
) -> Option<(SpawnedPty, PtyStreams)> {
    let pool = app.try_state::<Pool>()?;
    if lock_recovering(&pool.0).is_empty() || !compatible(command, request) {
        return None;
    }
    let mut pool = lock_recovering(&pool.0);
    let index = pool.iter().position(|shell| match &shell.startup {
        Startup::Prompt(folder) => {
            hidden.is_none()
                && request.agent_type.as_deref() == Some("shell")
                && folder == &request.working_directory
                && command
                    .iter_extra_env_as_str()
                    .all(|(k, v)| k == "TERM" && v == "xterm-256color")
        }
        Startup::Waiting(pipe) => shell.connected(pipe),
    })?;
    let mut shell = pool.swap_remove(index);
    drop(pool);
    let streams = shell.streams.try_recv().ok()?;
    if shell.pty.child.try_wait().ok()?.is_some() {
        return None;
    }
    shell.pty.master.resize(size).ok()?;
    if let Startup::Waiting(mut pipe) = shell.startup {
        let gated = hidden.and_then(|line| {
            shell
                .pty
                .job
                .gate_command(line, request.agent_type.as_deref() == Some("codex"))
        });
        let data = frame(
            &request.working_directory,
            gated.as_deref().unwrap_or(""),
            command,
        )?;
        // One nonblocking write. The reader requires the full frame before running
        // anything, so a short write can safely fall back to a normal spawn.
        if pipe.write(&data).ok()? != data.len() {
            return None;
        }
    }
    Some((shell.pty, streams))
}

// Keep the launch data off the process command line, the terminal, and disk.
// Directory and environment are literal UTF-8 fields, never PowerShell source.
fn frame(cwd: &str, hidden: &str, command: &CommandBuilder) -> Option<Vec<u8>> {
    let mut data = vec![0u8; 4];
    for field in [cwd, hidden]
        .into_iter()
        .chain(command.iter_extra_env_as_str().flat_map(|(k, v)| [k, v]))
    {
        if field.contains('\0') || data.len() + field.len() + 1 > MAX_FRAME {
            return None;
        }
        data.extend_from_slice(field.as_bytes());
        data.push(0);
    }
    let size = (data.len() - 4) as u32;
    data[..4].copy_from_slice(&size.to_le_bytes());
    Some(data)
}

fn launch_pipe() -> Result<(String, File), PtyError> {
    let name = format!(
        "Termexo-Start-{}",
        crate::remote::token::generate_token().map_err(PtyError::Spawn)?
    );
    let path = HSTRING::from(format!(r"\\.\pipe\{name}"));
    // SAFETY: create a single non-inheritable, local-only pipe. The File takes
    // exclusive ownership of the valid server handle before spawning the shell.
    let pipe = unsafe {
        let handle = CreateNamedPipeW(
            &path,
            PIPE_ACCESS_OUTBOUND | FILE_FLAG_FIRST_PIPE_INSTANCE,
            PIPE_NOWAIT | PIPE_REJECT_REMOTE_CLIENTS,
            1,
            MAX_FRAME as u32,
            0,
            0,
            None,
        );
        if handle.is_invalid() {
            return Err(io::Error::last_os_error().into());
        }
        File::from_raw_handle(handle.0)
    };
    Ok((name, pipe))
}

enum Startup {
    Prompt(String),
    Waiting(File),
}

struct IdleShell {
    pty: SpawnedPty,
    startup: Startup,
    streams: mpsc::Receiver<PtyStreams>,
}

impl IdleShell {
    fn open(executable: &Path, directory: Option<String>) -> Result<Self, PtyError> {
        let mut cmd = CommandBuilder::new(executable);
        cmd.env("TERM", "xterm-256color");
        let startup = if let Some(folder) = directory.filter(|s| local_folder(s)) {
            cmd.cwd(&folder);
            // PowerShell initializes its formatting engine on the first object
            // written to the pipeline. Pay that cost while WebView2 loads.
            configure_shell(
                &mut cmd,
                SHELL,
                Some("$null = ($PSVersionTable.PSVersion | Out-String)"),
            );
            Startup::Prompt(folder)
        } else {
            let (name, pipe) = launch_pipe()?;
            cmd.cwd(executable.parent().unwrap());
            configure_shell(&mut cmd, SHELL, Some(&BOOTSTRAP.replace("__PIPE__", &name)));
            Startup::Waiting(pipe)
        };
        let job =
            ProcessJob::new(matches!(startup, Startup::Waiting(_))).map_err(PtyError::Spawn)?;
        let pty = SpawnedPty::open(PtySize::default(), cmd, job)?;
        let mut io = pty.streams()?;
        let (tx, streams) = mpsc::sync_channel(1);
        // ConPTY waits for a cursor reply before starting the child. Keep the
        // original reader and any display bytes for the ordinary replay path.
        thread::spawn(move || {
            let mut startup = StartupCursor::default();
            let mut buffer = [0; 512];
            let mut display = Vec::new();
            while !startup.done {
                let Ok(n) = io.reader.read(&mut buffer) else {
                    return;
                };
                if n == 0 {
                    return;
                }
                display.extend(startup.accept(buffer[..n].to_vec(), |reply| {
                    let _ = io.writer.write_all(reply);
                }));
            }
            io.reader = Box::new(Cursor::new(display).chain(io.reader));
            let _ = tx.send(io);
        });
        Ok(Self {
            pty,
            startup,
            streams,
        })
    }

    fn connected(&self, pipe: &File) -> bool {
        let mut pid = 0;
        // SAFETY: the pipe and child process handles are still owned by this
        // slot. Only release launch data to the very child created for it.
        unsafe { GetNamedPipeClientProcessId(HANDLE(pipe.as_raw_handle()), &mut pid) }.is_ok()
            && Some(pid) == self.pty.child.process_id()
    }
}

// Nothing from a workspace is interpolated here. Only the approved hidden
// launch is a script block. Ordinary visible commands still go through PSReadLine.
const BOOTSTRAP: &str = r#". (& {
    $ErrorActionPreference = 'Stop'
    try {
        $pipe = [IO.Pipes.NamedPipeClientStream]::new('.', '__PIPE__', [IO.Pipes.PipeDirection]::In)
        $pipe.Connect(5000)
        $null = ($PWD | Out-String)
        $reader = [IO.BinaryReader]::new($pipe)
        $count = $reader.ReadInt32()
        $bytes = $reader.ReadBytes($count)
        $reader.Dispose()
        if ($bytes.Length -ne $count) { exit 1 }
        $parts = [Text.Encoding]::UTF8.GetString($bytes).Split([char]0)
        for ($i = 2; $i -lt $parts.Length - 1; $i += 2) {
            [Environment]::SetEnvironmentVariable($parts[$i], $parts[$i + 1])
        }
        Set-Location -LiteralPath $parts[0]
        [Environment]::CurrentDirectory = $parts[0]
        return [scriptblock]::Create($parts[1])
    } catch { Write-Error $_ -ErrorAction Continue; exit 1 }
})"#;

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn first_grid_limits_the_number_of_idle_shells_and_never_creates_a_database() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("workspaces.db");
        assert!(grid_targets(&path).is_err());
        assert!(!path.exists());
        let db = Connection::open(&path).unwrap();
        db.execute_batch("CREATE TABLE workspaces (created_at INTEGER, layout_json TEXT)")
            .unwrap();
        let mut layout = serde_json::json!({
            "layout":"grid", "sortOrder": 0, "gridRows":3, "gridColumns":3,
            "terminals": [
                {"shell":"powershell.exe"}, {"shell":"powershell.exe"},
                {"shell":"pwsh.exe"}, {"commonActionId":"do-not-run"}, {}, {}, {}
            ]
        });
        db.execute(
            "INSERT INTO workspaces VALUES (0, ?1)",
            [r#"{"sortOrder":1,"layout":"single"}"#],
        )
        .unwrap();
        db.execute(
            "INSERT INTO workspaces VALUES (1, ?1)",
            [layout.to_string()],
        )
        .unwrap();
        assert_eq!(grid_targets(&path).unwrap().len(), 4);
        layout["gridColumns"] = 1.into();
        db.execute(
            "UPDATE workspaces SET layout_json = ?1 WHERE created_at=1",
            [layout.to_string()],
        )
        .unwrap();
        assert_eq!(grid_targets(&path).unwrap().len(), 2);
        layout["terminals"].as_array_mut().unwrap().truncate(4);
        db.execute(
            "UPDATE workspaces SET layout_json = ?1 WHERE created_at=1",
            [layout.to_string()],
        )
        .unwrap();
        assert_eq!(grid_targets(&path).unwrap().len(), 2);
        layout["layout"] = "single".into();
        db.execute(
            "UPDATE workspaces SET layout_json = ?1 WHERE created_at=1",
            [layout.to_string()],
        )
        .unwrap();
        assert!(grid_targets(&path).unwrap().is_empty());
    }

    #[test]
    fn unsupported_environments_and_oversized_or_ambiguous_frames_use_regular_startup() {
        let directory = tempfile::tempdir().unwrap();
        let mut request: TerminalStartRequest = serde_json::from_value(serde_json::json!({
            "terminalId":"test", "shell":SHELL, "workingDirectory":directory.path(),
            "cols":80, "rows":24, "agentType":"shell"
        }))
        .unwrap();
        let mut command = CommandBuilder::new(SHELL);
        command.env("PATH", system_powershell().unwrap().parent().unwrap());
        assert!(compatible(&command, &request));
        assert!(!compatible(&CommandBuilder::new("pwsh.exe"), &request));
        command.env("PSModulePath", "custom");
        assert!(!compatible(&command, &request));
        request.account_login = true;
        assert!(!compatible(&CommandBuilder::new(SHELL), &request));
        assert!(frame("cwd", "ok", &command).is_some());
        assert!(frame("cwd", &"x".repeat(MAX_FRAME), &command).is_none());
        assert!(frame("cwd", "x\0y", &command).is_none());
    }

    #[test]
    fn local_prompt_accepts_real_input_and_excludes_network_and_relative_paths() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().to_str().unwrap();
        assert!(!local_folder(r"\\server\share"));
        assert!(!local_folder("C:relative"));
        assert!(!local_folder(".."));
        if !local_folder(path) {
            return;
        }
        let slot = IdleShell::open(&system_powershell().unwrap(), Some(path.to_owned())).unwrap();
        assert!(matches!(slot.startup, Startup::Prompt(_)));
        let mut io = slot.streams.recv_timeout(Duration::from_secs(5)).unwrap();
        io.writer
            .write_all(b"[IO.File]::WriteAllText('ready.txt', [string](3*17))\r")
            .unwrap();
        io.writer.flush().unwrap();
        until(|| {
            std::fs::read_to_string(root.path().join("ready.txt")).is_ok_and(|text| text == "51")
        });
    }

    fn until(mut condition: impl FnMut() -> bool) {
        let deadline = Instant::now() + Duration::from_secs(12);
        while !condition() {
            assert!(
                Instant::now() < deadline,
                "PowerShell did not respond in time"
            );
            thread::sleep(Duration::from_millis(15));
        }
    }

    #[test]
    fn prepared_shell_waits_for_release_preserves_literal_input_and_stays_interactive() {
        let root = tempfile::tempdir().unwrap();
        let dir = root.path().join("test [1] ' $");
        std::fs::create_dir(&dir).unwrap();
        let marker = dir.join("started.txt");
        let mut slot = IdleShell::open(&system_powershell().unwrap(), None).unwrap();
        let Startup::Waiting(pipe) = &slot.startup else {
            panic!()
        };
        until(|| slot.connected(pipe));
        let Startup::Waiting(mut pipe) = slot.startup else {
            panic!()
        };
        let mut io = slot.streams.recv_timeout(Duration::from_secs(2)).unwrap();
        let mut cmd = CommandBuilder::new(SHELL);
        let literal = "O'Brien $PWD (2 + 2) & café";
        cmd.env("TERMEXO_TEST_LITERAL", literal);
        let line =
            "[IO.File]::WriteAllText((Join-Path $PWD 'started.txt'), $env:TERMEXO_TEST_LITERAL)";
        let gated = slot.pty.job.gate_command(line, false).unwrap();
        let data = frame(dir.to_str().unwrap(), &gated, &cmd).unwrap();
        assert_eq!(pipe.write(&data).unwrap(), data.len());
        drop(pipe);
        thread::sleep(Duration::from_millis(150));
        assert!(!marker.exists());
        slot.pty.job.release_startup().unwrap();
        until(|| std::fs::read_to_string(&marker).is_ok_and(|text| text == literal));
        io.writer
            .write_all(b"[IO.File]::WriteAllText('second.txt', [string](12+15))\r")
            .unwrap();
        io.writer.flush().unwrap();
        until(|| std::fs::read_to_string(dir.join("second.txt")).is_ok_and(|text| text == "27"));
    }
}
