//! Asks the site for new notices and shows them as Windows notifications.

use std::{fs, path::PathBuf, sync::Mutex, time::Duration};

use serde::Deserialize;
use tauri::{AppHandle, Manager};
use windows::{
    core::{h, IInspectable, Interface, HSTRING},
    Data::Xml::Dom::{XmlDocument, XmlElement},
    Foundation::TypedEventHandler,
    UI::Notifications::{NotificationSetting, ToastNotification, ToastNotificationManager},
};
use winreg::{enums::HKEY_CURRENT_USER, RegKey};

const APP_ID: &str = "in.edu.srmist.cadence";
const WAIT: Duration = Duration::from_secs(120);

#[derive(Deserialize)]
struct Answer {
    known: bool,
    items: Vec<Item>,
}

#[derive(Deserialize)]
struct Item {
    title: String,
    body: String,
    path: String,
}

/// One check at a time, so a notice never shows twice.
static CHECKING: Mutex<()> = Mutex::new(());
/// Windows forgets what a click should do once the notification it belongs to is dropped.
static SHOWN: Mutex<Vec<ToastNotification>> = Mutex::new(Vec::new());

fn key_file(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_local_data_dir().ok()?.join("notices-key"))
}

pub fn key(app: &AppHandle) -> Option<String> {
    let key = fs::read_to_string(key_file(app)?).ok()?;
    is_key(&key).then_some(key)
}

fn is_key(text: &str) -> bool {
    text.len() == 64 && text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

pub fn start(app: &AppHandle, key: &str) {
    if let (true, Some(file)) = (is_key(key), key_file(app)) {
        if let Some(folder) = file.parent() {
            let _ = fs::create_dir_all(folder);
        }
        let _ = fs::write(file, key);
    }
}

pub fn stop(app: &AppHandle) {
    if let Some(file) = key_file(app) {
        let _ = fs::remove_file(file);
    }
}

/// Gives notifications our name and icon. Windows shows none from a program it cannot name.
pub fn register(app: &AppHandle) {
    let Ok((entry, _)) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(format!(r"Software\Classes\AppUserModelId\{APP_ID}")) else {
        return;
    };
    let _ = entry.set_value("DisplayName", &"Cadence");
    if let Ok(folder) = app.path().app_local_data_dir() {
        let icon = folder.join("notice.png");
        if fs::create_dir_all(&folder).is_ok() && fs::write(&icon, include_bytes!("../icons/icon.png")).is_ok() {
            let _ = entry.set_value("IconUri", &icon.to_string_lossy().as_ref());
        }
    }
}

pub fn allowed() -> bool {
    ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))
        .and_then(|notifier| notifier.Setting())
        // Unknown until the first one was shown.
        .map_or(true, |setting| setting == NotificationSetting::Enabled)
}

pub fn watch(app: AppHandle) {
    std::thread::spawn(move || loop {
        check(&app);
        std::thread::sleep(WAIT);
    });
}

pub fn check(app: &AppHandle) {
    let _one = CHECKING.lock().unwrap_or_else(|e| e.into_inner());
    // Notices are handed out once, so none are taken while Windows would hide them.
    let Some(mine) = key(app).filter(|_| allowed()) else { return };
    let Some(answer) = fetch(crate::SITE, &mine) else { return };
    // The account may have changed while the answer was on its way.
    if key(app).as_deref() != Some(mine.as_str()) {
        return;
    }
    if !answer.known {
        return stop(app);
    }
    for item in answer.items {
        let _ = show(app, &item.title, &item.body, &item.path);
    }
}

fn fetch(site: &str, key: &str) -> Option<Answer> {
    ureq::get(format!("{site}/api/v1/device/notices"))
        .config()
        .timeout_global(Some(Duration::from_secs(20)))
        .build()
        .header("X-Device-Key", key)
        .call()
        .ok()?
        .body_mut()
        .read_json()
        .ok()
}

fn card(title: &str, body: &str) -> windows::core::Result<XmlDocument> {
    let xml = XmlDocument::new()?;
    xml.LoadXml(h!(r#"<toast><visual><binding template="ToastGeneric"><text/><text/></binding></visual></toast>"#))?;
    let texts = xml.GetElementsByTagName(h!("text"))?;
    for (place, words) in [title, body].into_iter().enumerate() {
        // Set as text, never as markup: names in here were typed by other people.
        texts.Item(place as u32)?.cast::<XmlElement>()?.SetInnerText(&HSTRING::from(words))?;
    }
    Ok(xml)
}

pub fn show(app: &AppHandle, title: &str, body: &str, path: &str) -> windows::core::Result<()> {
    let toast = ToastNotification::CreateToastNotification(&card(title, body)?)?;
    let (app, path) = (app.clone(), path.to_owned());
    toast.Activated(&TypedEventHandler::<ToastNotification, IInspectable>::new(move |_, _| {
        crate::open(&app, Some(&path));
        Ok(())
    }))?;
    ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))?.Show(&toast)?;
    let mut shown = SHOWN.lock().unwrap_or_else(|e| e.into_inner());
    shown.push(toast);
    if shown.len() > 20 {
        shown.remove(0);
    }
    Ok(())
}

/// The first time the window closes, says where Cadence went.
pub fn explain_once(app: &AppHandle) {
    let Ok(folder) = app.path().app_local_data_dir() else { return };
    let told = folder.join("told-about-tray");
    if !told.exists() && fs::write(told, "").is_ok() {
        let _ = show(app, "Cadence is still on", "It stays next to the clock so notifications reach you. Right-click its icon to quit.", "/today");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{io::{Read, Write}, net::TcpListener};

    /// A site that answers once and returns what it was asked.
    fn site(status: &'static str, body: &'static str) -> (String, std::thread::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let asked = std::thread::spawn(move || {
            let (mut socket, _) = listener.accept().unwrap();
            let mut request = [0; 4096];
            let n = socket.read(&mut request).unwrap();
            write!(socket, "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
            String::from_utf8_lossy(&request[..n]).to_lowercase()
        });
        (address, asked)
    }

    #[test]
    fn reads_notices_and_keeps_the_key_out_of_the_address() {
        let key = "a".repeat(64);
        let (address, asked) = site("200 OK", r#"{"known":true,"items":[{"id":"1","title":"New exam date","body":"CT1","path":"/exams"}]}"#);
        let answer = fetch(&address, &key).unwrap();
        assert!(answer.known);
        assert_eq!(answer.items[0].title, "New exam date");
        let asked = asked.join().unwrap();
        assert!(asked.starts_with("get /api/v1/device/notices http"));
        assert!(asked.contains(&format!("x-device-key: {key}")));
    }

    #[test]
    fn a_broken_site_is_not_an_unknown_key() {
        let (address, _asked) = site("503 Service Unavailable", r#"{"error":"Try again later"}"#);
        assert!(fetch(&address, &"a".repeat(64)).is_none());
    }

    #[test]
    fn accepts_only_real_keys() {
        assert!(is_key(&"0f".repeat(32)));
        assert!(!is_key("../../x") && !is_key(&"G".repeat(64)) && !is_key(""));
    }

    #[test]
    fn typed_names_stay_text() {
        let xml = card("<b>&\"Ravi\"", "</text><action/>").unwrap().GetXml().unwrap().to_string();
        assert!(xml.contains("&lt;b&gt;&amp;") && !xml.contains("<action"), "{xml}");
    }
}
