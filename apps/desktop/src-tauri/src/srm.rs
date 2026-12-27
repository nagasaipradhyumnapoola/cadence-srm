//! The student's own SRM Academia session on this computer. It only ever reads pages.
//!
//! The password is typed on SRM's page and never seen here. The session is locked by Windows to this Windows
//! user, belongs to one Cadence account, and is never sent to Cadence, to a log, or to the web page.

use std::{
    collections::BTreeMap,
    fs,
    io::Read,
    path::PathBuf,
    sync::Mutex,
    time::{Duration, SystemTime},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder};
use windows::Win32::{
    Foundation::{LocalFree, HLOCAL},
    Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB},
};

/// Another address can be built in to test against practice pages on this computer.
const SRM: &str = match option_env!("CADENCE_SRM") {
    Some(site) => site,
    None => "https://academia.srmist.edu.in",
};
const PAGES: &str = "/srm_university/academia-academic-services/page/";
const WINDOW: &str = "srm";
const AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0";
const MAX_BYTES: u64 = 8 * 1024 * 1024;
const GAP: Duration = Duration::from_secs(1);
const HOUR: Duration = Duration::from_secs(3600);
const PER_HOUR: usize = 20;

type Cookies = BTreeMap<String, String>;

#[derive(Serialize, Deserialize)]
struct Session {
    user: String,
    cookies: Cookies,
}

#[derive(Serialize, Default)]
pub struct Reply {
    pub connected: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub html: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<&'static str>,
}

/// When pages were read, oldest first. Also keeps reads one at a time.
static READS: Mutex<Vec<SystemTime>> = Mutex::new(Vec::new());

/// Takes its time, so it must not run on the window's own thread.
pub fn answer(app: &AppHandle, kind: &str, user: &str, page: &str) -> Reply {
    let mut reply = Reply::default();
    match kind {
        "srm.signin" => sign_in(app, user),
        "srm.disconnect" => forget(app),
        "srm.page" => match read_mine(app, user, page) {
            Ok(html) => reply.html = Some(html),
            Err(reason) => reply.error = Some(reason),
        },
        _ => {}
    }
    reply.connected = load(app).is_some_and(|s| !user.is_empty() && s.user == user);
    reply
}

fn is_srm(url: &Url) -> bool {
    Url::parse(SRM).is_ok_and(|site| site.origin() == url.origin())
}

/// SRM's own page in a private window. It has no way to talk to this app. Ends when SRM lets the student in, or the window closes.
fn sign_in(app: &AppHandle, user: &str) {
    if user.is_empty() || app.get_webview_window(WINDOW).is_some() {
        return;
    }
    let Ok(site) = Url::parse(SRM) else { return };
    let window = WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::External(site.clone()))
        .title(format!("Sign in to SRM ({})", site.host_str().unwrap_or_default()))
        .inner_size(520.0, 720.0)
        .center()
        .incognito(true)
        .user_agent(AGENT)
        .on_navigation(|url| is_srm(url) || url.scheme() == "about")
        .build();
    if window.is_err() {
        return;
    }
    let mut checked = Cookies::new();
    while let Some(window) = app.get_webview_window(WINDOW) {
        std::thread::sleep(Duration::from_millis(1200));
        let Ok(found) = site.join("/srm_university/").map(|url| window.cookies_for_url(url)) else { return };
        let mut cookies: Cookies = found.unwrap_or_default().iter().map(|c| (c.name().to_string(), c.value().to_string())).collect();
        if cookies.is_empty() || cookies == checked {
            continue;
        }
        checked = cookies.clone();
        // SRM decides who is signed in, so SRM is asked.
        if let Ok(Some(_)) = read("My_Attendance", &mut cookies) {
            save(app, &Session { user: user.to_string(), cookies });
            let _ = window.close();
            return;
        }
    }
}

fn read_mine(app: &AppHandle, user: &str, page: &str) -> Result<String, &'static str> {
    let mut reads = READS.lock().unwrap_or_else(|e| e.into_inner());
    let mut session = load(app).filter(|s| s.user == user).ok_or("signed_out")?;
    let now = SystemTime::now();
    reads.retain(|at| now.duration_since(*at).is_ok_and(|age| age < HOUR));
    if reads.len() >= PER_HOUR {
        return Err("busy");
    }
    if let Some(age) = reads.last().and_then(|at| now.duration_since(*at).ok()) {
        std::thread::sleep(GAP.saturating_sub(age));
    }
    reads.push(SystemTime::now());

    let before = session.cookies.clone();
    let Some(html) = read(page, &mut session.cookies)? else {
        forget(app);
        return Err("signed_out");
    };
    if session.cookies != before {
        save(app, &session);
    }
    Ok(html)
}

/// Only the student's own pages, and never another address.
fn is_page(page: &str) -> bool {
    page.len() <= 63 && page.starts_with("My_") && page.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
}

/// SRM shows its sign-in page with a normal answer, so the page itself has to be looked at.
fn is_sign_in(html: &str) -> bool {
    let title = html.split_once("<title>").and_then(|(_, rest)| rest.split_once("</title>")).map(|(title, _)| title.trim_end());
    html.contains("id=\"signinPage\"") || title.is_some_and(|t| t.ends_with("Login"))
}

/// None when SRM answers with its sign-in page. Cookies SRM renews are put into the given ones.
fn read(page: &str, cookies: &mut Cookies) -> Result<Option<String>, &'static str> {
    if !is_page(page) {
        return Err("server");
    }
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(30)))
        .http_status_as_error(false)
        .max_redirects(0)
        .max_redirects_will_error(false)
        .build()
        .into();
    let header = cookies.iter().map(|(name, value)| format!("{name}={value}")).collect::<Vec<_>>().join("; ");
    let mut answer = agent
        .get(format!("{SRM}{PAGES}{page}"))
        .header("User-Agent", AGENT)
        .header("Accept", "text/html")
        .header("Cookie", header)
        .call()
        .map_err(|_| "offline")?;
    match answer.status().as_u16() {
        200 => {}
        300..=399 | 401 | 403 => return Ok(None),
        _ => return Err("server"),
    }
    for line in answer.headers().get_all("set-cookie").iter().filter_map(|v| v.to_str().ok()) {
        keep(cookies, line);
    }
    let mut html = Vec::new();
    let size = answer.body_mut().as_reader().take(MAX_BYTES + 1).read_to_end(&mut html).map_err(|_| "offline")?;
    if size as u64 > MAX_BYTES {
        return Err("server");
    }
    let html = String::from_utf8_lossy(&html).into_owned();
    Ok((!is_sign_in(&html)).then_some(html))
}

fn keep(cookies: &mut Cookies, line: &str) {
    let first = line.split(';').next().unwrap_or_default();
    let Some((name, value)) = first.split_once('=').map(|(n, v)| (n.trim(), v.trim())) else { return };
    if value.is_empty() || line.to_ascii_lowercase().contains("max-age=0") {
        cookies.remove(name);
    } else if !name.is_empty() {
        cookies.insert(name.to_string(), value.to_string());
    }
}

fn file(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_local_data_dir().ok()?.join("srm-session"))
}

fn load(app: &AppHandle) -> Option<Session> {
    serde_json::from_slice(&lock(&fs::read(file(app)?).ok()?, false)?).ok()
}

fn save(app: &AppHandle, session: &Session) {
    let (Some(file), Ok(plain)) = (file(app), serde_json::to_vec(session)) else { return };
    if let Some(folder) = file.parent() {
        let _ = fs::create_dir_all(folder);
    }
    if let Some(locked) = lock(&plain, true) {
        let _ = fs::write(file, locked);
    }
}

pub fn forget(app: &AppHandle) {
    if let Some(file) = file(app) {
        let _ = fs::remove_file(file);
    }
}

/// Windows keeps the key and gives it only to this Windows user.
fn lock(data: &[u8], close: bool) -> Option<Vec<u8>> {
    let input = CRYPT_INTEGER_BLOB { cbData: data.len().try_into().ok()?, pbData: data.as_ptr().cast_mut() };
    let mut output = CRYPT_INTEGER_BLOB::default();
    // SAFETY: `input` points at `data` for the whole call and is only read. On success Windows owns `output` until it is freed below.
    unsafe {
        if close {
            CryptProtectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output).ok()?;
        } else {
            CryptUnprotectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output).ok()?;
        }
        let result = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(output.pbData.cast())));
        Some(result)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_locked_session_opens_again_and_hides_what_is_in_it() {
        let locked = lock(b"JSESSIONID=practice", true).unwrap();
        assert!(!locked.windows(8).any(|part| part == b"practice"));
        assert_eq!(lock(&locked, false).unwrap(), b"JSESSIONID=practice");
        assert!(lock(b"not locked by Windows", false).is_none());
    }

    #[test]
    fn only_the_students_own_pages_are_read() {
        assert!(is_page("My_Attendance") && is_page("My_Time_Table_2023_24"));
        for bad in ["WELCOME", "My_../x", "My_A?b=1", "", "http://evil.example", "My_é"] {
            assert!(!is_page(bad), "{bad}");
        }
    }

    #[test]
    fn stays_on_srm() {
        assert!(is_srm(&Url::parse(&format!("{SRM}/accounts/p/1/signin")).unwrap()));
        for bad in ["https://academia.srmist.edu.in.evil.example/", "https://evil.example/", "ftp://academia.srmist.edu.in/"] {
            assert!(!is_srm(&Url::parse(bad).unwrap()), "{bad}");
        }
    }

    #[test]
    fn knows_the_sign_in_page() {
        assert!(is_sign_in("<title>Academia - Academic Web Services Login</title>"));
        assert!(is_sign_in("<div id=\"signinPage\">"));
        assert!(!is_sign_in("<title>My Attendance</title><table>"));
    }

    #[test]
    fn keeps_renewed_cookies() {
        let mut cookies = Cookies::from([("a".into(), "1".into()), ("b".into(), "2".into())]);
        keep(&mut cookies, "a=3; Path=/; HttpOnly");
        keep(&mut cookies, "b=gone; Max-Age=0");
        assert_eq!(cookies, Cookies::from([("a".into(), "3".into())]));
    }
}
