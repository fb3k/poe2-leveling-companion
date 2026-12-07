mod log_watcher;

use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State,
};

#[derive(Default)]
struct WatchState(Mutex<Option<log_watcher::WatchHandle>>);

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct WatchStatus {
    ok: bool,
    error: Option<String>,
    path: String,
}

#[tauri::command]
fn detect_log_path() -> Option<String> {
    log_watcher::detect_path()
}

#[tauri::command]
fn start_log_watch(app: AppHandle, state: State<WatchState>, path: String) -> Result<(), String> {
    if !std::path::Path::new(&path).is_file() {
        return Err(format!("File not found: {path}"));
    }
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(old) = guard.take() {
        old.stop();
    }
    let app_ev = app.clone();
    let app_st = app.clone();
    let p = path.clone();
    let handle = log_watcher::spawn(
        path,
        move |ev| {
            let _ = app_ev.emit("log-event", ev);
        },
        move |ok, error| {
            let _ = app_st.emit("log-status", WatchStatus { ok, error, path: p.clone() });
        },
    );
    *guard = Some(handle);
    Ok(())
}

#[tauri::command]
fn stop_log_watch(state: State<WatchState>) {
    if let Ok(mut g) = state.0.lock() {
        if let Some(h) = g.take() {
            h.stop();
        }
    }
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    std::fs::write(&path, contents).map_err(|e| e.to_string())
}

/// Returns `(file_name, contents)` for every `.json` file directly inside `dir`, sorted by name.
#[tauri::command]
fn read_content_dir(dir: String) -> Result<Vec<(String, String)>, String> {
    let mut out = Vec::new();
    for entry in std::fs::read_dir(&dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let p = entry.path();
        if p.is_file() && p.extension().is_some_and(|e| e.eq_ignore_ascii_case("json")) {
            let name = p.file_name().unwrap_or_default().to_string_lossy().into_owned();
            let text = std::fs::read_to_string(&p).map_err(|e| format!("{name}: {e}"))?;
            out.push((name, text));
        }
    }
    out.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(out)
}

fn toggle_main_visibility(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
        } else {
            let _ = w.show();
            let _ = w.set_focus();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(WatchState::default())
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "Show / Hide", true, None::<&str>)?;
            let on_top = MenuItem::with_id(app, "ontop", "Toggle Always on Top", true, None::<&str>)?;
            let click = MenuItem::with_id(app, "clickthrough", "Toggle Click-through", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &on_top, &click, &quit])?;
            TrayIconBuilder::with_id("main-tray")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("POE2 Leveling Companion")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => toggle_main_visibility(app),
                    // The frontend owns these settings; forward so its state stays the source of truth.
                    "ontop" => {
                        let _ = app.emit("tray-action", "toggleOnTop");
                    }
                    "clickthrough" => {
                        let _ = app.emit("tray-action", "toggleClickThrough");
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_main_visibility(tray.app_handle());
                    }
                })
                .build(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            detect_log_path,
            start_log_watch,
            stop_log_watch,
            read_text_file,
            write_text_file,
            read_content_dir
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
