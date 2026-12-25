use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, WebviewUrl, WebviewWindowBuilder,
};

const PROD_URL: &str = "https://cadence-srm.vercel.app";

#[tauri::command]
fn open_workspace(app: tauri::AppHandle, path: Option<String>) {
    let target = format!("{}{}", PROD_URL, path.unwrap_or_else(|| "/scheduling".to_string()));
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.set_focus();
        let _ = win.eval(&format!("window.location.href = '{}';", target.replace('\'', "")));
        return;
    }
    let url = WebviewUrl::External(target.parse().expect("valid url"));
    let _ = WebviewWindowBuilder::new(&app, "main", url)
        .title("Cadence — SRMIST KTR")
        .inner_size(1240.0, 820.0)
        .min_inner_size(860.0, 620.0)
        .center()
        .build();
}

#[tauri::command]
fn toggle_pet_visibility(app: tauri::AppHandle) {
    if let Some(pet) = app.get_webview_window("pet") {
        if pet.is_visible().unwrap_or(false) {
            let _ = pet.hide();
        } else {
            let _ = pet.show();
        }
    }
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            open_workspace,
            toggle_pet_visibility,
            quit_app
        ])
        .setup(|app| {
            let show_pet = MenuItem::with_id(app, "show_pet", "Toggle Pip Pet", true, None::<&str>)?;
            let open_app = MenuItem::with_id(app, "open_app", "Open Cadence", true, None::<&str>)?;
            let open_ai = MenuItem::with_id(app, "open_ai", "Ask Pip (RAG)", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Cadence", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_app, &open_ai, &show_pet, &quit])?;

            if let Some(icon) = app.default_window_icon().cloned() {
                let _tray = TrayIconBuilder::new()
                    .icon(icon)
                    .menu(&menu)
                    .tooltip("Cadence · Pip Companion Pet")
                    .on_menu_event(|app, event| match event.id.as_ref() {
                        "open_app" => open_workspace(app.clone(), Some("/scheduling".to_string())),
                        "open_ai" => open_workspace(app.clone(), Some("/assistant".to_string())),
                        "show_pet" => toggle_pet_visibility(app.clone()),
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
                            let app = tray.app_handle();
                            open_workspace(app.clone(), Some("/scheduling".to_string()));
                        }
                    })
                    .build(app)?;
            }

            // Position Pip cleanly near bottom-right of primary screen
            if let Some(pet) = app.get_webview_window("pet") {
                if let Ok(Some(monitor)) = pet.primary_monitor() {
                    let size = monitor.size();
                    let scale = monitor.scale_factor();
                    let w = (size.width as f64 / scale) - 240.0;
                    let h = (size.height as f64 / scale) - 260.0;
                    let _ = pet.set_position(tauri::Position::Logical(tauri::LogicalPosition::new(w.max(20.0), h.max(20.0))));
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Cadence Desktop Pet");
}
