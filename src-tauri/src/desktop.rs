use crate::settings::{
    self, message, City, DisplayMode, SettingsUpdate, SettingsView, WindowSettings,
};
use std::{
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, TrayIconBuilder, TrayIconEvent},
    webview::NewWindowResponse,
    AppHandle, Manager, PhysicalPosition, PhysicalSize, Url, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_updater::UpdaterExt;

const SITE: &str = "https://mo3en.app/app";
const WINDOW: &str = "main";
const SETTINGS: &str = "window-settings.json";
const CITY: &str = "city.json";
static CHECKING_UPDATE: AtomicBool = AtomicBool::new(false);

fn live_dashboard(url: &Url) -> bool {
    url.scheme() == "https"
        && url.host_str() == Some("mo3en.app")
        && url.port_or_known_default() == Some(443)
        && url.path() == "/app"
        && url.username().is_empty()
        && url.password().is_none()
}

fn dashboard_allowed(url: &Url, development: bool) -> bool {
    live_dashboard(url)
        || (url.path() == "/app.html"
            && url.username().is_empty()
            && url.password().is_none()
            && ((matches!(url.scheme(), "http" | "https")
                && url.host_str() == Some("tauri.localhost")
                && url.port().is_none())
                || (url.scheme() == "tauri" && url.host_str() == Some("localhost"))
                || (development
                    && url.scheme() == "http"
                    && url.host_str() == Some("127.0.0.1")
                    && url.port() == Some(5173))))
}

fn dashboard_window(window: &WebviewWindow) -> Result<Url, String> {
    // WebView2's fetch IPC supplies the origin. Check the document path in Rust as well.
    let url = window.url().map_err(message)?;
    if dashboard_allowed(&url, cfg!(debug_assertions)) {
        Ok(url)
    } else {
        Err("Desktop controls are available only on the dashboard".into())
    }
}

fn current_mode(window: &WebviewWindow) -> Result<DisplayMode, String> {
    if window.is_fullscreen().map_err(message)? {
        return Ok(DisplayMode::Fullscreen);
    }
    if window.is_maximized().map_err(message)? {
        return Ok(DisplayMode::Workarea);
    }
    Ok(DisplayMode::Windowed)
}

fn apply_mode(window: &WebviewWindow, mode: DisplayMode) -> Result<(), String> {
    if mode == DisplayMode::Fullscreen {
        // Windows restores the window placement captured on entry to fullscreen.
        if window.is_maximized().map_err(message)? {
            window.unmaximize().map_err(message)?;
        }
        return window.set_fullscreen(true).map_err(message);
    }
    if window.is_fullscreen().map_err(message)? {
        window.set_fullscreen(false).map_err(message)?;
    }
    if mode == DisplayMode::Workarea {
        window.maximize().map_err(message)
    } else {
        window.unmaximize().map_err(message)
    }
}

fn place_window(
    window: &WebviewWindow,
    preferences: &WindowSettings,
    move_to_display: bool,
) -> Result<(), String> {
    if preferences.secondary && move_to_display {
        let primary = window.primary_monitor().map_err(message)?;
        let monitor = window
            .available_monitors()
            .map_err(message)?
            .into_iter()
            .find(|monitor| {
                primary
                    .as_ref()
                    .is_none_or(|primary| primary.position() != monitor.position())
            });
        if let Some(monitor) = monitor {
            apply_mode(window, DisplayMode::Windowed)?;
            let area = monitor.work_area();
            let normal = window.outer_size().map_err(message)?;
            let width = normal.width.min(area.size.width);
            let height = normal.height.min(area.size.height);
            window
                .set_size(PhysicalSize::new(width, height))
                .map_err(message)?;
            window
                .set_position(PhysicalPosition::new(
                    area.position.x + ((area.size.width - width) / 2) as i32,
                    area.position.y + ((area.size.height - height) / 2) as i32,
                ))
                .map_err(message)?;
        }
    }
    apply_mode(window, preferences.display_mode)
}

#[tauri::command]
fn desktop_settings(window: WebviewWindow) -> Result<SettingsView, String> {
    let app = window.app_handle();
    let url = dashboard_window(&window)?;
    let using_bundled_dashboard = !cfg!(debug_assertions) && !live_dashboard(&url);
    Ok(SettingsView {
        window: settings::read(app, SETTINGS).unwrap_or_default(),
        can_start: settings::can_start(),
        startup: settings::starts_with_windows(),
        active_mode: current_mode(&window)?,
        version: app.package_info().version.to_string(),
        using_bundled_dashboard,
    })
}

#[tauri::command]
fn save_desktop_settings(
    window: WebviewWindow,
    settings: SettingsUpdate,
) -> Result<SettingsView, String> {
    dashboard_window(&window)?;
    let app = window.app_handle();
    let previous: WindowSettings = settings::read(app, SETTINGS).unwrap_or_default();
    if settings.startup != settings::starts_with_windows() {
        settings::set_startup(settings.startup)?;
    }
    settings::write(app, SETTINGS, &settings.window)?;
    let reposition = settings.window.secondary && !previous.secondary;
    if reposition || previous.display_mode != settings.window.display_mode {
        place_window(&window, &settings.window, reposition)?;
    }
    desktop_settings(window)
}

#[tauri::command]
fn set_display_mode(window: WebviewWindow, mode: DisplayMode) -> Result<DisplayMode, String> {
    dashboard_window(&window)?;
    apply_mode(&window, mode)?;
    Ok(mode)
}

#[tauri::command]
fn window_control(window: WebviewWindow, control: &str) -> Result<(), String> {
    dashboard_window(&window)?;
    match control {
        "minimize" => window.minimize().map_err(message),
        "close" => window.hide().map_err(message),
        "drag" => window.start_dragging().map_err(message),
        _ => Err("Unknown window control".into()),
    }
}

#[tauri::command]
fn desktop_city(window: WebviewWindow) -> Result<Option<City>, String> {
    dashboard_window(&window)?;
    Ok(settings::read::<City>(window.app_handle(), CITY).filter(City::is_valid))
}

#[tauri::command]
fn save_desktop_city(window: WebviewWindow, city: City) -> Result<(), String> {
    dashboard_window(&window)?;
    if !city.is_valid() {
        return Err("Invalid city".into());
    }
    settings::write(window.app_handle(), CITY, &city)
}

fn notify(app: &AppHandle, title: &str, body: &str) -> bool {
    app.notification()
        .builder()
        .title(title.chars().take(130).collect::<String>())
        .body(body.chars().take(450).collect::<String>())
        .show()
        .is_ok()
}

#[tauri::command]
fn desktop_notify(window: WebviewWindow, title: &str, message: &str) -> Result<bool, String> {
    dashboard_window(&window)?;
    Ok(notify(window.app_handle(), title, message))
}

fn show_dashboard(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn open_dashboard(window: WebviewWindow, focus: bool, reload: bool) {
    tauri::async_runtime::spawn(async move {
        let site = Url::parse(SITE).expect("valid dashboard address");
        let available = !cfg!(debug_assertions)
            && match reqwest::Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .timeout(Duration::from_secs(3))
                .build()
            {
                Ok(client) => client
                    .head(site.clone())
                    .send()
                    .await
                    .is_ok_and(|response| response.status().is_success()),
                Err(_) => false,
            };

        if available {
            if reload && window.url().is_ok_and(|url| live_dashboard(&url)) {
                let _ = window.reload();
            } else if let Err(error) = window.navigate(site) {
                eprintln!("Dashboard navigation failed: {error}");
            }
        } else if reload {
            if window.url().is_ok_and(|url| live_dashboard(&url)) {
                if let Ok(mut url) = window
                    .app_handle()
                    .config()
                    .build
                    .dev_url
                    .clone()
                    .filter(|_| cfg!(debug_assertions))
                    .map_or_else(|| Url::parse("http://tauri.localhost/"), Ok)
                {
                    url.set_path("/app.html");
                    let _ = window.navigate(url);
                }
            } else {
                let _ = window.reload();
            }
        }

        let _ = window.show();
        if focus {
            let _ = window.set_focus();
        }
    });
}

fn check_for_update(app: AppHandle, manual: bool) {
    if cfg!(debug_assertions) || CHECKING_UPDATE.swap(true, Ordering::AcqRel) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let result = async {
            if let Some(update) = app.updater()?.check().await? {
                update.download_and_install(|_, _| {}, || {}).await?;
            } else if manual {
                notify(&app, "معين", "أنت تستخدم أحدث إصدار.");
            }
            Ok::<(), tauri_plugin_updater::Error>(())
        }
        .await;
        CHECKING_UPDATE.store(false, Ordering::Release);
        if let Err(error) = result {
            eprintln!("Update check failed: {error}");
            if manual {
                notify(
                    &app,
                    "تعذّر التحقق من التحديث",
                    "تحقّق من الاتصال وحاول مرة أخرى.",
                );
            }
        }
    });
}

fn tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "إظهار معين", true, None::<&str>)?;
    let refresh = MenuItem::with_id(app, "refresh", "تحديث لوحة اليوم", true, None::<&str>)?;
    let top = CheckMenuItem::with_id(
        app,
        "top",
        "إبقاء النافذة في المقدمة",
        true,
        false,
        None::<&str>,
    )?;
    let update = MenuItem::with_id(app, "update", "التحقق من تحديث التطبيق", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "إنهاء معين", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &refresh, &top, &update, &separator, &quit])?;
    TrayIconBuilder::with_id("mo3en")
        .icon(
            app.default_window_icon()
                .expect("bundled application icon")
                .clone(),
        )
        .tooltip("معين")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id().as_ref() {
            "open" => show_dashboard(app),
            "refresh" => {
                if let Some(window) = app.get_webview_window(WINDOW) {
                    open_dashboard(window, true, true);
                }
            }
            "top" => {
                if let Some(window) = app.get_webview_window(WINDOW) {
                    let _ = window.set_always_on_top(top.is_checked().unwrap_or(false));
                }
            }
            "update" => check_for_update(app.clone(), true),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::DoubleClick {
                    button: MouseButton::Left,
                    ..
                }
            ) {
                show_dashboard(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

pub fn run() -> tauri::Result<()> {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            show_dashboard(app)
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            desktop_settings,
            save_desktop_settings,
            set_display_mode,
            window_control,
            desktop_city,
            save_desktop_city,
            desktop_notify
        ])
        .setup(|app| {
            let handle = app.handle();
            if let Err(error) = settings::migrate(handle) {
                eprintln!("Could not import local settings: {error}");
            }
            let preferences: WindowSettings = settings::read(handle, SETTINGS).unwrap_or_default();
            let window = WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("app.html".into()))
                .title("معين")
                .inner_size(1320.0, 920.0)
                .min_inner_size(380.0, 480.0)
                .decorations(false)
                .visible(false)
                .focused(!preferences.background)
                .initialization_script(include_str!("../bridge.js"))
                .on_navigation(|url| dashboard_allowed(url, cfg!(debug_assertions)))
                .on_new_window(|_, _| NewWindowResponse::Deny)
                .build()?;
            let close = window.clone();
            window.on_window_event(move |event| {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = close.hide();
                }
            });
            if let Err(error) = place_window(&window, &preferences, true) {
                eprintln!("Could not apply window preferences: {error}");
            }
            tray(handle)?;
            open_dashboard(window, !preferences.background, false);
            check_for_update(handle.clone(), false);
            Ok(())
        })
        .run(tauri::generate_context!())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_dashboard_pages_can_navigate_inside_desktop() {
        for url in [
            SITE,
            "http://tauri.localhost/app.html",
            "tauri://localhost/app.html",
        ] {
            assert!(dashboard_allowed(&Url::parse(url).unwrap(), false), "{url}");
        }
        for url in [
            "https://mo3en.app/",
            "http://mo3en.app/app",
            "https://mo3en.app:444/app",
            "https://mo3en.app.example/app",
            "https://x@mo3en.app/app",
            "http://tauri.localhost.example/app.html",
            "http://127.0.0.1:5173/app.html",
        ] {
            assert!(
                !dashboard_allowed(&Url::parse(url).unwrap(), false),
                "{url}"
            );
        }
        assert!(dashboard_allowed(
            &Url::parse("http://127.0.0.1:5173/app.html").unwrap(),
            true
        ));
    }
}
