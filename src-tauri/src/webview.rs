//! Whether the installed webview runtime can render Termexo's interface.
//!
//! On Windows the Chromium version determines CSS support, and an old WebView2 needs an upgrade.
//! Unix uses the platform's WebKit runtime; its version must never be compared to Chromium's.

use serde::Serialize;

/// Match the main window and the HTML boot screen before WebView2 paints its first page.
pub const WORKBENCH_BACKGROUND: tauri::window::Color = tauri::window::Color(13, 21, 30, 255);

// A hidden WebView2 suspends painting. Showing it at navigation completion then exposes
// Chromium's empty dark surface before the first frame. Keep its original viewport
// and renderer active just outside the navy client area until it has painted.
#[cfg(windows)]
struct FirstPage(std::sync::Once);

#[cfg(windows)]
pub fn prepare_startup(app: &tauri::App) {
    use tauri::Manager;

    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let view: &tauri::Webview = window.as_ref();
    // Move only the child webview, never the desktop window or its saved bounds.
    if let Err(error) = view.set_position(tauri::PhysicalPosition::new(-32768, 0)) {
        tracing::warn!(%error, "Could not stage the initial WebView2 page");
        return;
    }
    app.manage(FirstPage(std::sync::Once::new()));
    // A stalled resource or failed navigation must never leave the retry UI hidden.
    let view = view.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(5)).await;
        reveal_startup(&view);
    });
}

#[tauri::command]
pub fn startup_painted(webview: tauri::Webview) {
    #[cfg(windows)]
    reveal_startup(&webview);
    #[cfg(not(windows))]
    let _ = webview;
}

#[cfg(windows)]
fn reveal_startup(view: &tauri::Webview) {
    use tauri::Manager;

    if view.label() == "main" {
        if let Some(first) = view.try_state::<FirstPage>() {
            first.0.call_once(|| {
                if let Err(error) = view.set_position(tauri::PhysicalPosition::new(0, 0)) {
                    tracing::warn!(%error, "Could not reveal the initial workbench page");
                }
            });
        }
    }
}

/// Lowest Chromium major the interface renders correctly on.
///
/// The stylesheets state colours through `color-mix()` and `oklch()`, which Chromium evaluates
/// only from 111; below that it drops every declaration using them and those surfaces fall back
/// to whatever was declared before. Container queries and `:has()`, which the terminal layout
/// leans on, landed earlier at 105, so 111 is the binding constraint.
const MINIMUM_CHROMIUM_MAJOR: u32 = 111;

/// Microsoft's own page for the Evergreen runtime, which is where an upgrade has to come from.
pub const DOWNLOAD_URL: &str = "https://developer.microsoft.com/microsoft-edge/webview2/";

/// What the frontend needs to explain a runtime it cannot render on.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebviewStatus {
    /// Full runtime version, absent when the native webview runtime is unavailable.
    pub version: Option<String>,
    /// Chromium major on Windows; absent on WebKit platforms or when the version is unreadable.
    pub major: Option<u32>,
    pub minimum_major: u32,
    /// False when the runtime is missing, unreadable, or older than the minimum.
    pub supported: bool,
    pub download_url: &'static str,
}

/// The running WebView cannot change engines until this process restarts. Reuse the
/// preflight result so the status request never repeats discovery on the window thread.
pub fn runtime_version() -> Option<&'static str> {
    static VERSION: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
    VERSION
        .get_or_init(|| tauri::webview_version().ok())
        .as_deref()
}

/// Reports the runtime this process is rendering on.
pub fn status() -> WebviewStatus {
    let version = runtime_version().map(str::to_owned);
    let major = if cfg!(windows) {
        version.as_deref().and_then(chromium_major)
    } else {
        None
    };
    let supported = supports_runtime(version.as_deref());
    WebviewStatus {
        version,
        major,
        minimum_major: MINIMUM_CHROMIUM_MAJOR,
        // An unreadable version is treated as unsupported: the alternative is staying silent
        // about a runtime that may well be the reason the window looks wrong.
        supported,
        download_url: DOWNLOAD_URL,
    }
}

fn supports_runtime(version: Option<&str>) -> bool {
    // Linux and macOS use WebKit, whose version is unrelated to Chromium's major number.
    // Their native runtime is supplied by the OS/package manager, not the WebView2 installer.
    match version {
        Some(version) if !cfg!(windows) => !version.trim().is_empty(),
        Some(version) => {
            chromium_major(version).is_some_and(|major| major >= MINIMUM_CHROMIUM_MAJOR)
        }
        None => false,
    }
}

/// The leading component of a `major.minor.build.patch` runtime version.
fn chromium_major(version: &str) -> Option<u32> {
    version.split('.').next()?.trim().parse().ok()
}

/// Warns, outside the window, that there is no runtime to open a window in.
///
/// Nothing else reports this: Tauri fails to build the webview and the process dies with a
/// message no one sees, which is exactly what a user who installed Termexo from npm — and so
/// never ran an installer that could deploy WebView2 — is left with.
#[cfg(windows)]
pub fn warn_runtime_missing() {
    use std::os::windows::ffi::OsStrExt;

    use windows::core::PCWSTR;
    use windows::Win32::UI::WindowsAndMessaging::{
        MessageBoxW, IDYES, MB_ICONERROR, MB_SYSTEMMODAL, MB_YESNO,
    };

    fn wide(value: &str) -> Vec<u16> {
        std::ffi::OsStr::new(value)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    let text = wide(&format!(
        "Terminex requires the Microsoft Edge WebView2 Runtime, which is missing on this computer.\n\n\
         Choose one installation method:\n\
         1. Choose Yes, download the Evergreen Bootstrapper and run it.\n\
         2. Run winget install --id Microsoft.EdgeWebView2Runtime in a terminal.\n\n\
         Restart Terminex after installation.\n\n\
         Download: {DOWNLOAD_URL}\n\n\
         Open the download page now?"
    ));
    let caption = wide("Terminex could not start");

    // SAFETY: both buffers are NUL-terminated and outlive the call, and a null owner window is
    // valid for a dialog raised before any window exists.
    let choice = unsafe {
        MessageBoxW(
            None,
            PCWSTR(text.as_ptr()),
            PCWSTR(caption.as_ptr()),
            MB_YESNO | MB_ICONERROR | MB_SYSTEMMODAL,
        )
    };
    if choice == IDYES {
        let _ = crate::commands::update::open_url(DOWNLOAD_URL);
    }
}

#[cfg(not(windows))]
pub fn warn_runtime_missing() {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn main_and_secondary_windows_start_with_the_same_dark_surface() {
        let config: tauri::utils::config::Config =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let color = config.app.windows[0].background_color.unwrap();
        assert_eq!(color, WORKBENCH_BACKGROUND);
        let html = include_str!("../../apps/desktop-ui/src/index.html");
        let css = format!("#{:02x}{:02x}{:02x}", color.0, color.1, color.2);
        assert!(html.contains(&format!("background: {css};")));
        assert!(html.contains(&format!("var(--surface-inset, {css})")));
        assert_eq!(color.3, 255);
        assert!(color.0.max(color.1).max(color.2) < 48);
    }

    #[test]
    fn reads_the_chromium_major_from_a_runtime_version() {
        assert_eq!(chromium_major("152.0.4191.66"), Some(152));
        assert_eq!(chromium_major("111.0.1661.44"), Some(111));
    }

    #[test]
    fn refuses_a_version_it_cannot_read() {
        assert_eq!(chromium_major(""), None);
        assert_eq!(chromium_major("unknown"), None);
    }

    #[test]
    fn a_runtime_below_the_minimum_is_not_supported() {
        assert!(!supports_runtime(None));
        assert!(!supports_runtime(Some("")));
        if cfg!(windows) {
            assert!(!supports_runtime(Some("110.0.0.0")));
            assert!(supports_runtime(Some("111.0.0.0")));
        } else {
            assert!(supports_runtime(Some("2.52.6")));
        }
    }
}
