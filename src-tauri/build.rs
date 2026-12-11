fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&[
        "desktop_settings",
        "save_desktop_settings",
        "set_display_mode",
        "window_control",
        "desktop_city",
        "save_desktop_city",
        "desktop_notify",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("failed to build Mo3en desktop configuration");
}
