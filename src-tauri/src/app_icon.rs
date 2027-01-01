//! Keep the running icon stable until the next full launch, including newly opened windows.
use std::fs;
use std::path::{Path, PathBuf};

use tauri::{image::Image, Manager, State};

const PACK: &[u8] = include_bytes!("../icons/Terminex-Colors.zip");
const PACK_NAME: &str = "Terminex-Colors.zip";
const CHOICE: &str = "icon-color.txt";

// Windows requires DWORD alignment when decoding a PNG as an icon resource.
#[repr(align(4))]
struct AlignedPng<const N: usize>([u8; N]);

struct Variant {
    name: &'static str,
    icon: Image<'static>,
    png: &'static [u8],
}

static COLORS: &[Variant] = &[
    Variant {
        name: "Lime",
        icon: tauri::include_image!("../apps/desktop-ui/public/terminex-lime.png"),
        png: &AlignedPng(*include_bytes!(
            "../../apps/desktop-ui/public/terminex-lime.png"
        ))
        .0,
    },
    Variant {
        name: "Emerald",
        icon: tauri::include_image!("../apps/desktop-ui/public/terminex-emerald.png"),
        png: &AlignedPng(*include_bytes!(
            "../../apps/desktop-ui/public/terminex-emerald.png"
        ))
        .0,
    },
    Variant {
        name: "Marigold",
        icon: tauri::include_image!("../apps/desktop-ui/public/terminex-marigold.png"),
        png: &AlignedPng(*include_bytes!(
            "../../apps/desktop-ui/public/terminex-marigold.png"
        ))
        .0,
    },
    Variant {
        name: "Crimson",
        icon: tauri::include_image!("../apps/desktop-ui/public/terminex-crimson.png"),
        png: &AlignedPng(*include_bytes!(
            "../../apps/desktop-ui/public/terminex-crimson.png"
        ))
        .0,
    },
    Variant {
        name: "Amethyst",
        icon: tauri::include_image!("../apps/desktop-ui/public/terminex-amethyst.png"),
        png: &AlignedPng(*include_bytes!(
            "../../apps/desktop-ui/public/terminex-amethyst.png"
        ))
        .0,
    },
    Variant {
        name: "Graphite",
        icon: tauri::include_image!("../apps/desktop-ui/public/terminex-graphite.png"),
        png: &AlignedPng(*include_bytes!(
            "../../apps/desktop-ui/public/terminex-graphite.png"
        ))
        .0,
    },
];

fn find(name: &str) -> Option<&'static Variant> {
    COLORS.iter().find(|v| v.name == name)
}

pub(crate) struct AppIcon {
    directory: PathBuf,
    active: &'static Variant,
    #[cfg(windows)]
    taskbar: std::sync::OnceLock<Option<taskbar::Icon>>,
}

impl AppIcon {
    fn load(directory: PathBuf) -> Self {
        let saved = fs::read_to_string(directory.join(CHOICE)).unwrap_or_default();
        Self {
            directory,
            #[cfg(windows)]
            taskbar: std::sync::OnceLock::new(),
            active: find(saved.trim()).unwrap_or(&COLORS[0]),
        }
    }

    fn save(&self, color: &str) -> Result<(), String> {
        let choice = find(color).ok_or("Unknown icon color.")?;
        write_asset(&self.directory.join(CHOICE), choice.name.as_bytes())
            .map_err(|e| format!("Could not save the icon color: {e}"))
    }

    pub(crate) fn apply_to_window(&self, window: &tauri::Window) {
        if let Err(error) = window.set_icon(self.image()) {
            tracing::warn!(%error, "Could not set the Terminex window icon");
        }
        // Tauri sets ICON_SMALL. Windows also needs ICON_BIG for the taskbar and Alt+Tab.
        #[cfg(windows)]
        if let Ok(hwnd) = window.hwnd() {
            if let Some(icon) = self.taskbar.get_or_init(|| taskbar::Icon::new(self.active)) {
                icon.apply(hwnd);
            }
        }
    }

    pub(crate) fn image(&self) -> Image<'static> {
        self.active.icon.clone()
    }
}

// The original ZIP travels inside the executable, including portable and npm installations.
fn write_asset(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if fs::read(path).is_ok_and(|old| old == bytes) {
        return Ok(());
    }
    let parent = path.parent().expect("app asset directory");
    fs::create_dir_all(parent)?;
    let temporary = tempfile::NamedTempFile::new_in(parent)?;
    fs::write(temporary.path(), bytes)?;
    temporary.persist(path)?;
    Ok(())
}

pub(crate) fn initialize(app: &tauri::AppHandle, data: &Path) -> Option<PathBuf> {
    let directory = data.join("Terminex Icons");
    let state = AppIcon::load(directory.clone());
    let color = state.active;
    let png = directory.join(format!("Terminex-{}.png", color.name));
    for window in app.webview_windows().values() {
        state.apply_to_window(&window.as_ref().window());
    }
    app.manage(state);
    if let Err(error) = write_asset(&directory.join(PACK_NAME), PACK) {
        tracing::warn!(%error, "Could not install the icon pack");
    } else {
        #[cfg(windows)]
        update_shortcuts(directory, color.name);
    }
    write_asset(&png, color.png).ok().map(|_| png)
}

#[cfg(windows)]
mod taskbar;

#[cfg(windows)]
fn update_shortcuts(directory: PathBuf, color: &'static str) {
    // Only existing shortcuts pointing at this executable qualify. Never restart Explorer.
    std::thread::spawn(move || {
        let (Ok(exe), Some(root)) = (std::env::current_exe(), std::env::var_os("SystemRoot"))
        else {
            return;
        };
        let mut command = std::process::Command::new(
            PathBuf::from(root).join(r"System32\WindowsPowerShell\v1.0\powershell.exe"),
        );
        crate::process::hide_window(&mut command);
        let result = command
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                include_str!("app_icon.ps1"),
            ])
            .env("TERMINEX_ICON_DIR", &directory)
            .env("TERMINEX_ICON_COLOR", color)
            .env("TERMINEX_ICON_TARGET", exe)
            .output();
        let output = match result {
            Ok(output) if output.status.success() => output,
            _ => {
                tracing::warn!("Could not refresh Windows shortcut icons");
                return;
            }
        };
        // The previous build wrote the right .lnk but Explorer kept displaying old art.
        // Refresh once on upgrade, on a color change or when repairing a shortcut.
        let last = directory.join("taskbar-color.txt");
        if !output.stdout.is_empty() || fs::read_to_string(&last).as_deref().ok() != Some(color) {
            taskbar::refresh_shell();
            if let Err(error) = write_asset(&last, color.as_bytes()) {
                tracing::warn!(%error, "Could not remember the taskbar icon");
            }
        }
    });
}

#[tauri::command]
pub(crate) fn icon_colors(icon: State<'_, AppIcon>) -> (&'static str, &'static str) {
    let saved = AppIcon::load(icon.directory.clone());
    (icon.active.name, saved.active.name)
}

#[tauri::command]
pub(crate) fn set_icon_color(icon: State<'_, AppIcon>, color: String) -> Result<(), String> {
    icon.save(&color)
}

#[tauri::command]
pub(crate) fn show_icon_pack(icon: State<'_, AppIcon>) -> Result<(), String> {
    write_asset(&icon.directory.join(PACK_NAME), PACK).map_err(|e| e.to_string())?;
    crate::commands::open::open_directory(icon.directory.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_to_lime_and_applies_each_choice_only_on_restart() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("icons");
        let running = AppIcon::load(path.clone());
        assert_eq!(running.active.name, "Lime");
        assert_eq!(COLORS.len(), 6);
        for color in COLORS {
            running.save(color.name).unwrap();
            assert_eq!(running.active.name, "Lime");
            let next = AppIcon::load(path.clone());
            assert_eq!(next.active.name, color.name);
            assert_eq!((next.image().width(), next.image().height()), (128, 128));
            for ext in ["png", "ico"] {
                let name = format!("Terminex-{}.{ext}", color.name);
                assert!(PACK.windows(name.len()).any(|w| w == name.as_bytes()));
            }
        }
        assert!(running.save("../bad").is_err());
        assert_eq!(AppIcon::load(path.clone()).active.name, "Graphite");
        fs::write(path.join(CHOICE), "unknown").unwrap();
        assert_eq!(AppIcon::load(path).active.name, "Lime");
    }
}
