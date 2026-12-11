#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod desktop;
mod settings;

fn main() {
    if let Err(error) = desktop::run() {
        let detail = if let Some(path) = startup_log(&error.to_string()) {
            format!("تعذّر تشغيل معين.\n\nسجل الخطأ:\n{}", path.display())
        } else {
            format!("تعذّر تشغيل معين.\n\n{error}")
        };
        show_error(&detail);
        std::process::exit(1);
    }
}

fn startup_log(error: &str) -> Option<std::path::PathBuf> {
    let folder =
        std::path::PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("app.mo3en.planner");
    std::fs::create_dir_all(&folder).ok()?;
    let path = folder.join("startup.log");
    std::fs::write(&path, error).ok()?;
    Some(path)
}

#[cfg(windows)]
fn show_error(message: &str) {
    #[link(name = "user32")]
    extern "system" {
        fn MessageBoxW(
            window: *mut std::ffi::c_void,
            text: *const u16,
            caption: *const u16,
            kind: u32,
        ) -> i32;
    }
    let text: Vec<_> = message.encode_utf16().chain([0]).collect();
    let title: Vec<_> = "معين".encode_utf16().chain([0]).collect();
    unsafe { MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), 0x10) };
}

#[cfg(not(windows))]
fn show_error(message: &str) {
    eprintln!("{message}");
}
