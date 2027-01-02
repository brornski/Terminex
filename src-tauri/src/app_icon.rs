//! Keep the running icon stable until the next full launch, including newly opened windows.
use std::fs;
use std::path::{Path, PathBuf};

use tauri::{image::Image, Manager, State};

const WHITE: &str = "Terminex-12-Icons.zip";
const CIRCLES: &str = "Terminex-Circle-Icons.zip";
const SQUARES: &str = "Terminex-Colors.zip";
// Keep one copy of the archives even when multiple codegen units reference the table.
static PACKS: &[(&str, &[u8])] = &[
    (WHITE, include_bytes!("../icons/Terminex-12-Icons.zip")),
    (
        CIRCLES,
        include_bytes!("../icons/Terminex-Circle-Icons.zip"),
    ),
    (SQUARES, include_bytes!("../icons/Terminex-Colors.zip")),
];
const CHOICE: &str = "icon-color.txt";

// Windows requires DWORD alignment when decoding a PNG as an icon resource.
#[repr(align(4))]
struct AlignedPng<const N: usize>([u8; N]);

struct Variant {
    name: &'static str,
    icon: Image<'static>,
    png: &'static [u8],
}

impl Variant {
    fn pack_name(&self) -> &'static str {
        if self.name.starts_with("White-") {
            WHITE
        } else if self.name.ends_with("-Circle") {
            CIRCLES
        } else {
            SQUARES
        }
    }
}

macro_rules! variant {
    ($name:literal, $path:literal) => {
        Variant {
            name: $name,
            icon: tauri::include_image!($path),
            png: &AlignedPng(*include_bytes!(concat!("../", $path))).0,
        }
    };
}

// The first entry is the default. Keep the original IDs for both legacy silver sets.
static COLORS: &[Variant] = &[
    variant!(
        "Graphite-Circle",
        "../apps/desktop-ui/public/terminex-graphite-circle.png"
    ),
    variant!(
        "White-Crimson",
        "../apps/desktop-ui/public/terminex-white-crimson.png"
    ),
    variant!(
        "White-Maroon",
        "../apps/desktop-ui/public/terminex-white-maroon.png"
    ),
    variant!(
        "White-Orange",
        "../apps/desktop-ui/public/terminex-white-orange.png"
    ),
    variant!(
        "White-Marigold",
        "../apps/desktop-ui/public/terminex-white-marigold.png"
    ),
    variant!(
        "White-Lime",
        "../apps/desktop-ui/public/terminex-white-lime.png"
    ),
    variant!(
        "White-Emerald",
        "../apps/desktop-ui/public/terminex-white-emerald.png"
    ),
    variant!(
        "White-Blue",
        "../apps/desktop-ui/public/terminex-white-blue.png"
    ),
    variant!(
        "White-Navy",
        "../apps/desktop-ui/public/terminex-white-navy.png"
    ),
    variant!(
        "White-Amethyst",
        "../apps/desktop-ui/public/terminex-white-amethyst.png"
    ),
    variant!(
        "White-Pink",
        "../apps/desktop-ui/public/terminex-white-pink.png"
    ),
    variant!(
        "White-Graphite",
        "../apps/desktop-ui/public/terminex-white-graphite.png"
    ),
    variant!(
        "White-Transparent",
        "../apps/desktop-ui/public/terminex-white-transparent.png"
    ),
    variant!(
        "Crimson-Circle",
        "../apps/desktop-ui/public/terminex-crimson-circle.png"
    ),
    variant!(
        "Lime-Circle",
        "../apps/desktop-ui/public/terminex-lime-circle.png"
    ),
    variant!(
        "Emerald-Circle",
        "../apps/desktop-ui/public/terminex-emerald-circle.png"
    ),
    variant!(
        "Marigold-Circle",
        "../apps/desktop-ui/public/terminex-marigold-circle.png"
    ),
    variant!(
        "Amethyst-Circle",
        "../apps/desktop-ui/public/terminex-amethyst-circle.png"
    ),
    variant!("Lime", "../apps/desktop-ui/public/terminex-lime.png"),
    variant!("Emerald", "../apps/desktop-ui/public/terminex-emerald.png"),
    variant!(
        "Marigold",
        "../apps/desktop-ui/public/terminex-marigold.png"
    ),
    variant!("Crimson", "../apps/desktop-ui/public/terminex-crimson.png"),
    variant!(
        "Amethyst",
        "../apps/desktop-ui/public/terminex-amethyst.png"
    ),
    variant!(
        "Graphite",
        "../apps/desktop-ui/public/terminex-graphite.png"
    ),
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

// All original ZIPs travel inside the executable, including portable and npm installations.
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
    // Toast registration needs only the selected PNG. Check the three original archives
    // off the window thread, preserving the same repair behavior for existing installs.
    std::thread::spawn(move || install_packs(&directory, color));
    write_asset(&png, color.png).ok().map(|_| png)
}

fn install_packs(directory: &Path, color: &Variant) {
    #[cfg(windows)]
    if let Some(stamp) = taskbar::shortcut_stamp(directory, color.name) {
        if fs::read_to_string(directory.join("shortcut-check.txt"))
            .as_deref()
            .ok()
            == Some(&stamp)
            && fs::read_to_string(directory.join("taskbar-color.txt"))
                .as_deref()
                .ok()
                == Some(color.name)
        {
            return;
        }
    }
    #[cfg(windows)]
    let mut active_pack_ready = false;
    for &(name, bytes) in PACKS {
        if let Err(error) = write_asset(&directory.join(name), bytes) {
            tracing::warn!(%error, name, "Could not install icon pack");
        } else {
            #[cfg(windows)]
            if name == color.pack_name() {
                active_pack_ready = true;
            }
        }
    }
    #[cfg(windows)]
    if active_pack_ready {
        update_shortcuts(directory, color);
    }
}

#[cfg(windows)]
mod taskbar;

#[cfg(windows)]
fn update_shortcuts(directory: &Path, variant: &Variant) {
    let color = variant.name;
    // Only existing shortcuts pointing at this executable qualify. Never restart Explorer.
    let (Ok(exe), Some(root)) = (std::env::current_exe(), std::env::var_os("SystemRoot")) else {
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
        .env("TERMINEX_ICON_DIR", directory)
        .env("TERMINEX_ICON_COLOR", color)
        .env("TERMINEX_ICON_PACK", variant.pack_name())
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
    // The script may have changed a pin. Record the state only after a successful check.
    if let Some(stamp) = taskbar::shortcut_stamp(directory, color) {
        let _ = write_asset(&directory.join("shortcut-check.txt"), stamp.as_bytes());
    }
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
    for &(name, bytes) in PACKS {
        write_asset(&icon.directory.join(name), bytes).map_err(|e| e.to_string())?;
    }
    crate::commands::open::open_directory(icon.directory.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_to_graphite_circle_and_applies_each_choice_only_on_restart() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("icons");
        let running = AppIcon::load(path.clone());
        assert_eq!(running.active.name, "Graphite-Circle");
        assert_eq!(running.active.png, include_bytes!("../icons/128x128.png"));
        assert_eq!(COLORS.len(), 24);
        assert_eq!(COLORS.iter().filter(|v| v.pack_name() == WHITE).count(), 12);
        for color in COLORS {
            running.save(color.name).unwrap();
            assert_eq!(running.active.name, "Graphite-Circle");
            let next = AppIcon::load(path.clone());
            assert_eq!(next.active.name, color.name);
            assert_eq!((next.image().width(), next.image().height()), (128, 128));
            let (_, pack) = PACKS
                .iter()
                .find(|(name, _)| *name == color.pack_name())
                .unwrap();
            for ext in ["png", "ico"] {
                let name = format!("Terminex-{}.{ext}", color.name);
                assert!(pack.windows(name.len()).any(|w| w == name.as_bytes()));
            }
        }
        assert!(running.save("../bad").is_err());
        assert_eq!(AppIcon::load(path.clone()).active.name, "Graphite");
        fs::write(path.join(CHOICE), "unknown").unwrap();
        assert_eq!(AppIcon::load(path).active.name, "Graphite-Circle");
    }
}
