mod notices;
mod srm;

use serde::Serialize;
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    window::Color,
    AppHandle, Manager, Theme, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use winreg::{enums::HKEY_CURRENT_USER, RegKey};

/// Another address can be built in to test against a site on this computer.
pub(crate) const SITE: &str = match option_env!("CADENCE_SITE") {
    Some(site) => site,
    None => "https://web-mrud.vercel.app",
};
const HIDDEN: &str = "--hidden";
const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

#[derive(Serialize)]
struct Answer {
    allowed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    srm: Option<srm::Reply>,
}

/// The only thing the site can ask of this app. See `lib/device.ts` in the web app.
#[tauri::command]
async fn device_message(app: AppHandle, message: String) -> Answer {
    let message: serde_json::Value = serde_json::from_str(&message).unwrap_or_default();
    if message["type"].as_str().is_some_and(|kind| kind.starts_with("srm.")) {
        let part = move |name: &str| message[name].as_str().unwrap_or_default().to_string();
        let reply = tauri::async_runtime::spawn_blocking(move || srm::answer(&app, &part("type"), &part("user"), &part("page"))).await;
        return Answer { allowed: notices::allowed(), srm: reply.ok() };
    }
    let check = |app: AppHandle| {
        std::thread::spawn(move || notices::check(&app));
    };
    match message["type"].as_str() {
        Some("key") => {
            notices::start(&app, message["key"].as_str().unwrap_or_default());
            check(app);
        }
        Some("clear") => notices::stop(&app),
        Some("check") => check(app),
        Some("settings") => {
            let _ = std::process::Command::new("explorer").arg("ms-settings:notifications").spawn();
        }
        _ => {}
    }
    Answer { allowed: notices::allowed(), srm: None }
}

/// Brings the window back, on a page of our own site if one is given.
pub(crate) fn open(app: &AppHandle, path: Option<&str>) {
    let Some(window) = app.get_webview_window("main") else { return };
    if let Some(path) = path.filter(|p| p.starts_with('/') && !p.starts_with("//") && !p.contains('\\')) {
        if let Ok(url) = format!("{SITE}{path}").parse() {
            let _ = window.navigate(url);
        }
    }
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
}

fn starts_with_windows() -> bool {
    RegKey::predef(HKEY_CURRENT_USER).open_subkey(RUN).and_then(|run| run.get_value::<String, _>("Cadence")).is_ok()
}

fn set_start_with_windows(on: bool) -> std::io::Result<()> {
    let (run, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(RUN)?;
    if on {
        run.set_value("Cadence", &format!("\"{}\" {HIDDEN}", std::env::current_exe()?.display()))
    } else {
        run.delete_value("Cadence")
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Opening Cadence again shows the one that is already running next to the clock.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| open(app, None)))
        .invoke_handler(tauri::generate_handler![device_message])
        .setup(|app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(format!("{SITE}/today").parse()?))
                .title("Cadence")
                .inner_size(1240.0, 820.0)
                .min_inner_size(380.0, 560.0)
                .center()
                .theme(Some(Theme::Dark))
                .background_color(Color(0, 0, 0, 255))
                .visible(!std::env::args().any(|a| a == HIDDEN))
                .initialization_script("window.cadenceWindows = true;")
                .build()?;

            let show = MenuItem::with_id(app, "open", "Open Cadence", true, None::<&str>)?;
            let start = CheckMenuItem::with_id(app, "start", "Start with Windows", true, starts_with_windows(), None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("Cadence")
                .menu(&Menu::with_items(app, &[&show, &start, &quit])?)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        open(tray.app_handle(), None);
                    }
                })
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "open" => open(app, None),
                    "start" => {
                        let _ = set_start_with_windows(!starts_with_windows());
                        let _ = start.set_checked(starts_with_windows());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            notices::register(app.handle());
            notices::watch(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            // Signed in: stay next to the clock so notices keep coming. Otherwise closing means closing.
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                // SRM's sign-in window really closes.
                if window.label() == "main" && notices::key(app).is_some() {
                    api.prevent_close();
                    let _ = window.hide();
                    notices::explain_once(app);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Cadence");
}
