//! The Mac app: a native window around the hosted editor.
//!
//! There is one codebase, the web app. This shell adds what a browser tab
//! cannot: a menu bar and its shortcuts, a window of its own, the native full
//! screen for the focus mode, downloads that land in Downloads. Everything it
//! does to the page is in `bridge.js`, injected when a page starts.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{collections::HashSet, fs, path::PathBuf, sync::Mutex};

use serde::{Deserialize, Serialize};
use tauri::{
    ipc::CapabilityBuilder,
    menu::{Menu, MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder},
    webview::DownloadEvent,
    AppHandle, Manager, Runtime, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_window_state::StateFlags;

/// The server a build opens when the user has not picked one: set
/// `OUTLINE_DOCS_URL` when building to ship an app that needs no setup.
const DEFAULT_SERVER_URL: Option<&str> = option_env!("OUTLINE_DOCS_URL");

const BRIDGE: &str = include_str!("bridge.js");

const WINDOW: &str = "main";

/// The page bundled in the app, where the server is chosen.
#[cfg(not(windows))]
const CHOOSER_URL: &str = "tauri://localhost/index.html";
#[cfg(windows)]
const CHOOSER_URL: &str = "http://tauri.localhost/index.html";

const ZOOM_STEP: f64 = 0.1;
const ZOOM_MIN: f64 = 0.5;
const ZOOM_MAX: f64 = 3.0;

#[derive(Default, Serialize, Deserialize)]
struct Settings {
    server_url: Option<String>,
}

struct AppState {
    settings: Mutex<Settings>,
    zoom: Mutex<f64>,
    /// Whether the full screen was entered for the focus mode: leaving the
    /// focus mode must not take a window out of a full screen the user chose.
    focus_owns_fullscreen: Mutex<bool>,
    /// Origins already allowed to call the two commands of the bridge.
    granted: Mutex<HashSet<String>>,
}

#[derive(Serialize)]
struct Config {
    server_url: Option<String>,
    default_url: Option<String>,
}

fn settings_path<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join("settings.json"))
}

fn load_settings<R: Runtime>(app: &AppHandle<R>) -> Settings {
    settings_path(app)
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn save_settings<R: Runtime>(app: &AppHandle<R>, settings: &Settings) -> Result<(), String> {
    let path = settings_path(app).ok_or("No place to save the settings.")?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|error| error.to_string())?;
    }
    let text = serde_json::to_string_pretty(settings).map_err(|error| error.to_string())?;
    fs::write(path, text).map_err(|error| error.to_string())
}

/// `write.example.com` → `https://write.example.com/`. Plain http is only
/// accepted for a server on this computer.
fn normalize_server_url(input: &str) -> Result<Url, String> {
    let input = input.trim();
    if input.is_empty() {
        return Err("Enter the address of your writing space.".into());
    }
    let with_scheme = if input.contains("://") {
        input.to_string()
    } else {
        format!("https://{input}")
    };
    let url = Url::parse(&with_scheme).map_err(|_| "This is not a valid address.".to_string())?;
    let host = url.host_str().ok_or("This is not a valid address.")?;
    let is_local = matches!(host, "localhost" | "127.0.0.1" | "[::1]");
    match url.scheme() {
        "https" => {}
        "http" if is_local => {}
        "http" => return Err("The address must start with https://".into()),
        _ => return Err("This is not a valid address.".into()),
    }
    Url::parse(&format!("{}/", url.origin().ascii_serialization()))
        .map_err(|_| "This is not a valid address.".to_string())
}

/// The effective server: the one chosen in the app, else the one of the build.
fn server_url(state: &AppState) -> Option<Url> {
    let chosen = state.settings.lock().unwrap().server_url.clone();
    chosen
        .as_deref()
        .or(DEFAULT_SERVER_URL)
        .and_then(|url| normalize_server_url(url).ok())
}

/// Lets the pages of this server, and of no other site, call the two commands
/// the bridge needs. A remote page gets nothing else: not the settings, not
/// the commands of Tauri itself.
fn grant_server<R: Runtime>(app: &AppHandle<R>, server: &Url) -> Result<(), String> {
    let origin = server.origin().ascii_serialization();
    let state = app.state::<AppState>();
    let mut granted = state.granted.lock().unwrap();
    if granted.contains(&origin) {
        return Ok(());
    }
    app.add_capability(
        CapabilityBuilder::new(format!("server-{}", granted.len()))
            .remote(format!("{origin}/*"))
            .window(WINDOW)
            .permission("allow-set-fullscreen")
            .permission("allow-open-external"),
    )
    .map_err(|error| error.to_string())?;
    granted.insert(origin);
    Ok(())
}

#[tauri::command]
fn get_config(state: State<AppState>) -> Config {
    Config {
        server_url: state.settings.lock().unwrap().server_url.clone(),
        default_url: DEFAULT_SERVER_URL.map(str::to_string),
    }
}

#[tauri::command]
fn set_server_url(
    app: AppHandle,
    window: WebviewWindow,
    state: State<AppState>,
    url: String,
) -> Result<(), String> {
    let server = normalize_server_url(&url)?;
    grant_server(&app, &server)?;
    {
        let mut settings = state.settings.lock().unwrap();
        settings.server_url = Some(server.to_string());
        save_settings(&app, &settings)?;
    }
    window.navigate(server).map_err(|error| error.to_string())
}

#[tauri::command]
fn set_fullscreen(window: WebviewWindow, state: State<AppState>, on: bool) -> Result<(), String> {
    let mut owns = state.focus_owns_fullscreen.lock().unwrap();
    let is_fullscreen = window.is_fullscreen().map_err(|error| error.to_string())?;
    if on && !is_fullscreen {
        window
            .set_fullscreen(true)
            .map_err(|error| error.to_string())?;
        *owns = true;
    } else if !on && *owns {
        *owns = false;
        if is_fullscreen {
            window
                .set_fullscreen(false)
                .map_err(|error| error.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
fn open_external(app: AppHandle, url: String) -> Result<(), String> {
    let parsed = Url::parse(&url).map_err(|_| "Invalid link.".to_string())?;
    if !matches!(parsed.scheme(), "http" | "https" | "mailto") {
        return Err("This kind of link cannot be opened.".into());
    }
    app.opener()
        .open_url(parsed.as_str(), None::<&str>)
        .map_err(|error| error.to_string())
}

fn build_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let change_server = MenuItemBuilder::with_id("change-server", "Change Server…")
        .accelerator("CmdOrCtrl+,")
        .build(app)?;
    let new_doc = MenuItemBuilder::with_id("new-doc", "New Document")
        .accelerator("CmdOrCtrl+N")
        .build(app)?;
    let reload = MenuItemBuilder::with_id("reload", "Reload")
        .accelerator("CmdOrCtrl+R")
        .build(app)?;
    // The shortcut of the web app, so the menu teaches the one that also
    // works in a browser
    let focus = MenuItemBuilder::with_id("focus", "Focus Mode")
        .accelerator("CmdOrCtrl+Alt+F")
        .build(app)?;
    let zoom_reset = MenuItemBuilder::with_id("zoom-reset", "Actual Size")
        .accelerator("CmdOrCtrl+0")
        .build(app)?;
    let zoom_in = MenuItemBuilder::with_id("zoom-in", "Zoom In")
        .accelerator("CmdOrCtrl+=")
        .build(app)?;
    let zoom_out = MenuItemBuilder::with_id("zoom-out", "Zoom Out")
        .accelerator("CmdOrCtrl+-")
        .build(app)?;
    let home = MenuItemBuilder::with_id("home", "All Documents")
        .accelerator("CmdOrCtrl+Shift+H")
        .build(app)?;
    let back = MenuItemBuilder::with_id("back", "Back")
        .accelerator("CmdOrCtrl+[")
        .build(app)?;
    let forward = MenuItemBuilder::with_id("forward", "Forward")
        .accelerator("CmdOrCtrl+]")
        .build(app)?;

    // only reassigned on macOS, where the app has a menu of its own
    #[allow(unused_mut)]
    let mut menu = MenuBuilder::new(app);

    #[cfg(target_os = "macos")]
    {
        let app_menu = SubmenuBuilder::new(app, "Outline Docs")
            .about(None)
            .separator()
            .item(&change_server)
            .separator()
            .services()
            .separator()
            .hide()
            .hide_others()
            .show_all()
            .separator()
            .quit()
            .build()?;
        menu = menu.item(&app_menu);
    }

    let mut file = SubmenuBuilder::new(app, "File").item(&new_doc).separator();
    if cfg!(not(target_os = "macos")) {
        file = file.item(&change_server).separator();
    }
    let file = file.close_window().build()?;

    let edit = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;

    let view = SubmenuBuilder::new(app, "View")
        .item(&reload)
        .separator()
        .item(&focus)
        .item(&PredefinedMenuItem::fullscreen(app, None)?)
        .separator()
        .item(&zoom_reset)
        .item(&zoom_in)
        .item(&zoom_out)
        .build()?;

    let go = SubmenuBuilder::new(app, "Go")
        .item(&home)
        .separator()
        .item(&back)
        .item(&forward)
        .build()?;

    let window = SubmenuBuilder::new(app, "Window")
        .minimize()
        .maximize()
        .build()?;

    menu.item(&file)
        .item(&edit)
        .item(&view)
        .item(&go)
        .item(&window)
        .build()
}

fn set_zoom<R: Runtime>(window: &WebviewWindow<R>, state: &AppState, change: Option<f64>) {
    let mut zoom = state.zoom.lock().unwrap();
    *zoom = match change {
        Some(delta) => (*zoom + delta).clamp(ZOOM_MIN, ZOOM_MAX),
        None => 1.0,
    };
    let _ = window.set_zoom(*zoom);
}

fn on_menu<R: Runtime>(app: &AppHandle<R>, id: &str) {
    let Some(window) = app.get_webview_window(WINDOW) else {
        return;
    };
    let state = app.state::<AppState>();
    match id {
        "change-server" => {
            if let Ok(url) = Url::parse(CHOOSER_URL) {
                let _ = window.navigate(url);
            }
        }
        "home" => {
            if let Some(url) = server_url(&state) {
                let _ = window.navigate(url);
            }
        }
        // The button of the web app, wherever it shows it
        "new-doc" => {
            let _ =
                window.eval("document.querySelector('[data-testid=\"new-doc-button\"]')?.click()");
        }
        // The web app owns the focus mode: press its shortcut for the user.
        // The native full screen follows through the bridge.
        "focus" => {
            let _ = window.eval(
                "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', \
                 metaKey: true, altKey: true, bubbles: true, cancelable: true }))",
            );
        }
        "reload" => {
            let _ = window.eval("window.location.reload()");
        }
        "back" => {
            let _ = window.eval("window.history.back()");
        }
        "forward" => {
            let _ = window.eval("window.history.forward()");
        }
        "zoom-in" => set_zoom(&window, &state, Some(ZOOM_STEP)),
        "zoom-out" => set_zoom(&window, &state, Some(-ZOOM_STEP)),
        "zoom-reset" => set_zoom(&window, &state, None),
        _ => {}
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                // a window reopened straight into full screen hides the fact
                // that the focus mode is off
                .with_state_flags(StateFlags::all() & !StateFlags::FULLSCREEN)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            get_config,
            set_server_url,
            set_fullscreen,
            open_external
        ])
        .menu(build_menu)
        .on_menu_event(|app, event| on_menu(app, event.id().as_ref()))
        .setup(|app| {
            let handle = app.handle().clone();
            app.manage(AppState {
                settings: Mutex::new(load_settings(&handle)),
                zoom: Mutex::new(1.0),
                focus_owns_fullscreen: Mutex::new(false),
                granted: Mutex::new(HashSet::new()),
            });

            let start = match server_url(&app.state::<AppState>()) {
                Some(server) => {
                    grant_server(&handle, &server)?;
                    WebviewUrl::External(server)
                }
                None => WebviewUrl::App("index.html".into()),
            };

            let downloads = handle.clone();
            WebviewWindowBuilder::new(app, WINDOW, start)
                .title("Outline Docs")
                .inner_size(1280.0, 860.0)
                .min_inner_size(640.0, 480.0)
                .initialization_script(BRIDGE)
                // Exports (Word, PDF, Markdown) go to Downloads, and Finder
                // shows the file once it is there
                .on_download(move |_webview, event| {
                    match event {
                        DownloadEvent::Requested { destination, .. } => {
                            if destination.is_relative() {
                                if let Ok(dir) = downloads.path().download_dir() {
                                    *destination = dir.join(&*destination);
                                }
                            }
                        }
                        DownloadEvent::Finished {
                            path: Some(path),
                            success: true,
                            ..
                        } => {
                            let _ = downloads.opener().reveal_item_in_dir(path);
                        }
                        _ => {}
                    }
                    true
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running the app");
}

#[cfg(test)]
mod tests {
    use super::normalize_server_url;

    #[test]
    fn adds_https_and_keeps_only_the_origin() {
        let url = normalize_server_url(" write.example.com/docs/123?x=1 ").unwrap();
        assert_eq!(url.as_str(), "https://write.example.com/");
    }

    #[test]
    fn keeps_a_port() {
        let url = normalize_server_url("https://write.example.com:8443").unwrap();
        assert_eq!(url.as_str(), "https://write.example.com:8443/");
    }

    #[test]
    fn accepts_plain_http_on_this_computer_only() {
        assert!(normalize_server_url("http://localhost:3000").is_ok());
        assert!(normalize_server_url("http://127.0.0.1:3000").is_ok());
        assert!(normalize_server_url("http://write.example.com").is_err());
    }

    #[test]
    fn rejects_what_is_not_a_web_address() {
        assert!(normalize_server_url("").is_err());
        assert!(normalize_server_url("file:///etc/passwd").is_err());
        assert!(normalize_server_url("javascript://alert(1)").is_err());
    }
}
