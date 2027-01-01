//! The application owns one large icon for the lifetime of all its windows.
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_FLUSH};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateIconFromResourceEx, DestroyIcon, SendMessageW, HICON, ICON_BIG, LR_DEFAULTCOLOR,
    WM_SETICON,
};

use super::Variant;

// A process-wide USER handle, stored as the LPARAM passed to WM_SETICON.
pub(super) struct Icon(isize);

impl Icon {
    pub(super) fn new(color: &Variant) -> Option<Self> {
        // SAFETY: the PNG is an aligned, embedded resource from the same build as the header.
        // No LR_SHARED flag, so we own the result until the application state is dropped.
        match unsafe {
            CreateIconFromResourceEx(color.png, true, 0x00030000, 0, 0, LR_DEFAULTCOLOR)
        } {
            Ok(handle) => Some(Self(handle.0 as isize)),
            Err(error) => {
                tracing::warn!(%error, "Could not load the Terminex taskbar icon");
                None
            }
        }
    }

    pub(super) fn apply(&self, hwnd: HWND) {
        // SAFETY: the handle belongs to this application and outlives each window using it.
        unsafe {
            SendMessageW(
                hwnd,
                WM_SETICON,
                Some(WPARAM(ICON_BIG as usize)),
                Some(LPARAM(self.0)),
            );
        }
    }
}

impl Drop for Icon {
    fn drop(&mut self) {
        // SAFETY: only this owner releases the icon created above.
        unsafe {
            let _ = DestroyIcon(HICON(self.0 as *mut _));
        }
    }
}

pub(super) fn refresh_shell() {
    // Pinned groups retain the old image even after SHCNE_UPDATEITEM on their shortcut.
    // SAFETY: this event requires two null pointers. Runs on the shortcut worker thread.
    unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_FLUSH, None, None) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::core::w;
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, WM_GETICON, WS_POPUP,
    };

    #[test]
    fn windows_reads_each_color_as_the_large_icon() {
        for color in super::super::COLORS {
            let native = Icon::new(color).expect(color.name);
            let png = image::load_from_memory(color.png).unwrap().into_rgba8();
            assert_eq!(png.as_raw().as_slice(), color.icon.rgba());
            // SAFETY: a hidden, thread-local window using the system's STATIC class.
            unsafe {
                let window = CreateWindowExW(
                    Default::default(),
                    w!("STATIC"),
                    w!(""),
                    WS_POPUP,
                    0,
                    0,
                    1,
                    1,
                    None,
                    None,
                    None,
                    None,
                )
                .unwrap();
                native.apply(window);
                let observed =
                    SendMessageW(window, WM_GETICON, Some(WPARAM(ICON_BIG as usize)), None);
                DestroyWindow(window).unwrap();
                assert_eq!(observed.0, native.0, "{}", color.name);
            }
        }
    }
}
