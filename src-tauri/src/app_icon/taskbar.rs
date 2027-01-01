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

/// Avoid a separate PowerShell process on every launch. Only the digest of file metadata
/// is saved. If anything is unavailable, fall back to a full check of the shortcuts.
pub(super) fn shortcut_stamp(directory: &std::path::Path, color: &str) -> Option<String> {
    use std::os::windows::ffi::OsStringExt;
    use windows::Win32::UI::Shell::{
        SHGetFolderPathW, CSIDL_DESKTOPDIRECTORY, CSIDL_PROGRAMS, CSIDL_STARTUP, SHGFP_TYPE_CURRENT,
    };

    let mut folders = Vec::new();
    for id in [CSIDL_DESKTOPDIRECTORY, CSIDL_PROGRAMS, CSIDL_STARTUP] {
        let mut path = [0u16; 260];
        // SAFETY: SHGetFolderPathW expects a writable MAX_PATH buffer for the current user.
        unsafe {
            SHGetFolderPathW(
                None,
                id as i32,
                None,
                SHGFP_TYPE_CURRENT.0 as u32,
                &mut path,
            )
        }
        .ok()?;
        let end = path.iter().position(|c| *c == 0)?;
        folders.push(std::path::PathBuf::from(std::ffi::OsString::from_wide(
            &path[..end],
        )));
    }
    folders.push(
        std::path::PathBuf::from(std::env::var_os("APPDATA")?)
            .join(r"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"),
    );
    stamp_for(&std::env::current_exe().ok()?, directory, color, &folders)
}

fn stamp_for(
    exe: &std::path::Path,
    directory: &std::path::Path,
    color: &str,
    folders: &[std::path::PathBuf],
) -> Option<String> {
    use std::hash::{DefaultHasher, Hash, Hasher};

    let mut files = vec![
        exe.to_owned(),
        directory.join(format!("Terminex-{color}.ico")),
    ];
    for &(name, _) in super::PACKS {
        files.push(directory.join(name));
    }
    for folder in folders {
        let entries = match std::fs::read_dir(folder) {
            Ok(entries) => entries,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(_) => return None,
        };
        for entry in entries {
            let path = entry.ok()?.path();
            if path
                .extension()
                .is_some_and(|e| e.eq_ignore_ascii_case("lnk"))
            {
                files.push(path);
            }
        }
    }
    files.sort_unstable();
    let mut stamp = DefaultHasher::new();
    for file in files {
        let info = file.metadata().ok()?;
        file.hash(&mut stamp);
        info.len().hash(&mut stamp);
        info.modified().ok()?.hash(&mut stamp);
    }
    Some(format!("{:016x}", stamp.finish()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::core::w;
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, WM_GETICON, WS_POPUP,
    };

    #[test]
    fn shortcut_cache_tracks_icon_packs_and_new_or_changed_pins() {
        let temp = tempfile::tempdir().unwrap();
        let dir = temp.path();
        let exe = dir.join("termexo.exe");
        let pin = dir.join("Termexo.lnk");
        let color = "White-Crimson";
        let stamp = || stamp_for(&exe, dir, color, &[dir.to_owned()]);
        assert_eq!(stamp(), None);
        std::fs::write(&exe, "app").unwrap();
        for &(name, _) in super::super::PACKS {
            std::fs::write(dir.join(name), "pack").unwrap();
        }
        for variant in [color, "White-Blue"] {
            std::fs::write(dir.join(format!("Terminex-{variant}.ico")), "ico").unwrap();
        }
        let initial = stamp().unwrap();
        assert_eq!(stamp().unwrap(), initial);
        assert_ne!(
            stamp_for(&exe, dir, "White-Blue", &[dir.to_owned()]).unwrap(),
            initial
        );
        std::fs::write(&pin, "first").unwrap();
        let pinned = stamp().unwrap();
        assert_ne!(pinned, initial);
        std::fs::write(&pin, "changed").unwrap();
        assert_ne!(stamp().unwrap(), pinned);
        std::fs::remove_file(&pin).unwrap();
        assert_eq!(stamp().unwrap(), initial);
        std::fs::remove_file(dir.join(super::super::WHITE)).unwrap();
        assert_eq!(stamp(), None);
    }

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
