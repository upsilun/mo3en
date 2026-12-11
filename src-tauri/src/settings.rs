use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::{
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager};

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum DisplayMode {
    #[default]
    Windowed,
    Workarea,
    Fullscreen,
}

#[derive(Debug, Default, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct WindowSettings {
    pub secondary: bool,
    pub display_mode: DisplayMode,
    pub background: bool,
}

#[derive(Deserialize)]
pub struct SettingsUpdate {
    #[serde(flatten)]
    pub window: WindowSettings,
    pub startup: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsView {
    #[serde(flatten)]
    pub window: WindowSettings,
    pub can_start: bool,
    pub startup: bool,
    pub active_mode: DisplayMode,
    pub version: String,
    pub using_bundled_dashboard: bool,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct City {
    pub name: String,
    pub latitude: f64,
    pub longitude: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time_zone: Option<String>,
}

impl City {
    pub fn is_valid(&self) -> bool {
        !self.name.trim().is_empty()
            && self.name.chars().count() <= 100
            && (-90.0..=90.0).contains(&self.latitude)
            && (-180.0..=180.0).contains(&self.longitude)
            && self.time_zone.as_ref().is_none_or(|zone| {
                !zone.is_empty()
                    && zone.len() <= 65
                    && zone
                        .bytes()
                        .all(|byte| byte.is_ascii_alphanumeric() || b"/_+-".contains(&byte))
            })
    }
}

fn settings_path(app: &AppHandle, file: &str) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|directory| directory.join(file))
        .map_err(message)
}

pub fn read<T: DeserializeOwned>(app: &AppHandle, file: &str) -> Option<T> {
    fs::read(settings_path(app, file).ok()?)
        .ok()
        .and_then(|contents| serde_json::from_slice(&contents).ok())
}

pub fn write<T: Serialize>(app: &AppHandle, file: &str, value: &T) -> Result<(), String> {
    let path = settings_path(app, file)?;
    let temporary = path.with_extension("tmp");
    if let Some(directory) = path.parent() {
        fs::create_dir_all(directory).map_err(message)?;
    }
    fs::write(&temporary, serde_json::to_vec(value).map_err(message)?).map_err(message)?;
    fs::rename(temporary, path).map_err(message)
}

pub fn migrate(app: &AppHandle) -> Result<(), String> {
    if cfg!(debug_assertions) {
        return Ok(());
    }
    let roaming = app.path().config_dir().map_err(message)?;
    for file in ["window-settings.json", "city.json"] {
        let destination = settings_path(app, file)?;
        if destination.exists() {
            continue;
        }
        for legacy in ["معين", "mo3en"] {
            let source = roaming.join(legacy).join(file);
            if source.is_file() {
                if let Some(parent) = destination.parent() {
                    fs::create_dir_all(parent).map_err(message)?;
                }
                fs::copy(source, &destination).map_err(message)?;
                break;
            }
        }
    }
    Ok(())
}

pub fn can_start() -> bool {
    cfg!(windows) && !cfg!(debug_assertions)
}

fn startup_command(executable: &Path) -> String {
    format!("\"{}\" --startup", executable.display())
}

#[cfg(windows)]
fn startup_key() -> winreg::RegKey {
    winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
}

const STARTUP_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const STARTUP_NAME: &str = "app.mo3en.planner";

#[cfg(windows)]
pub fn starts_with_windows() -> bool {
    if !can_start() {
        return false;
    }
    let Ok(executable) = std::env::current_exe() else {
        return false;
    };
    startup_key()
        .open_subkey(STARTUP_KEY)
        .and_then(|key| key.get_value::<String, _>(STARTUP_NAME))
        .is_ok_and(|value| value.eq_ignore_ascii_case(&startup_command(&executable)))
}

#[cfg(not(windows))]
pub fn starts_with_windows() -> bool {
    false
}

#[cfg(windows)]
pub fn set_startup(enabled: bool) -> Result<(), String> {
    if !can_start() {
        return Ok(());
    }
    let (key, _) = startup_key().create_subkey(STARTUP_KEY).map_err(message)?;
    if enabled {
        let executable = std::env::current_exe().map_err(message)?;
        key.set_value(STARTUP_NAME, &startup_command(&executable))
            .map_err(message)
    } else {
        match key.delete_value(STARTUP_NAME) {
            Err(error) if error.kind() != ErrorKind::NotFound => Err(message(error)),
            _ => Ok(()),
        }
    }
}

#[cfg(not(windows))]
pub fn set_startup(_enabled: bool) -> Result<(), String> {
    Ok(())
}

pub fn message(error: impl std::fmt::Display) -> String {
    error.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn startup_quotes_paths_with_spaces() {
        assert_eq!(
            startup_command(Path::new(r"C:\Apps and Tools\Mo3en.exe")),
            r#""C:\Apps and Tools\Mo3en.exe" --startup"#
        );
    }

    #[test]
    fn desktop_reads_previous_window_preferences() {
        let settings: WindowSettings = serde_json::from_str(
            r#"{"secondary":true,"displayMode":"fullscreen","background":true}"#,
        )
        .unwrap();
        assert!(settings.secondary);
        assert_eq!(settings.display_mode, DisplayMode::Fullscreen);
        assert!(settings.background);
    }

    #[test]
    fn city_rejects_invalid_coordinates() {
        let mut city = City {
            name: "الرياض".into(),
            latitude: 24.71,
            longitude: 46.67,
            time_zone: Some("Asia/Riyadh".into()),
        };
        assert!(city.is_valid());
        city.longitude = 190.0;
        assert!(!city.is_valid());
    }
}
