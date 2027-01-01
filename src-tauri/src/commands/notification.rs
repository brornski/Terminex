use tauri::AppHandle;

use crate::notification;

/// Briefly signal new background activity. Never restart a flash on a focused window.
#[tauri::command]
pub fn set_taskbar_attention(window: tauri::Window, active: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::{
            FlashWindowEx, GetForegroundWindow, FLASHWINFO, FLASHW_STOP, FLASHW_TRAY,
        };

        let hwnd = window.hwnd().map_err(|error| error.to_string())?;
        // The user can switch back between the frontend event and this queued request.
        let flash = active && unsafe { GetForegroundWindow() } != hwnd;
        let info = FLASHWINFO {
            cbSize: std::mem::size_of::<FLASHWINFO>() as u32,
            hwnd,
            dwFlags: if flash { FLASHW_TRAY } else { FLASHW_STOP },
            uCount: if flash { 2 } else { 0 },
            dwTimeout: 0,
        };
        // The return value reports the previous active state, not whether the call succeeded.
        unsafe {
            let _ = FlashWindowEx(&info);
        }
        Ok(())
    }
    #[cfg(not(windows))]
    window
        .request_user_attention(active.then_some(tauri::UserAttentionType::Critical))
        .map_err(|error| error.to_string())
}

/// Shows a desktop toast, returning an error when the shell refuses to deliver it.
///
/// The frontend falls back to a system dialog on failure, which only works because this
/// command propagates the delivery result instead of discarding it.
#[tauri::command(async)]
pub fn show_desktop_notification(
    title: String,
    body: String,
    app: AppHandle,
) -> Result<(), String> {
    notification::show_toast(&app, &title, &body)
}
