//! Who may talk to the app, checked against the real capability file.

use tauri::{
    ipc::{CallbackFn, InvokeBody},
    test::{get_ipc_response, mock_builder, MockRuntime, INVOKE_KEY},
    webview::InvokeRequest,
    WebviewWindowBuilder,
};

/// Stands in for the real command: what is tested is who may call it.
#[tauri::command]
fn device_message(message: String) -> String {
    message
}

fn call(window: &tauri::WebviewWindow<MockRuntime>, from: &str) -> bool {
    let request = InvokeRequest {
        cmd: "device_message".into(),
        callback: CallbackFn(0),
        error: CallbackFn(1),
        url: from.parse().unwrap(),
        body: InvokeBody::Json(serde_json::json!({ "message": "{}" })),
        headers: Default::default(),
        invoke_key: INVOKE_KEY.to_string(),
    };
    get_ipc_response(window, request).is_ok()
}

#[test]
fn only_our_site_may_talk_to_the_app() {
    let app = mock_builder().invoke_handler(tauri::generate_handler![device_message]).build(tauri::generate_context!()).unwrap();
    let window = WebviewWindowBuilder::new(&app, "main", Default::default()).build().unwrap();
    assert!(call(&window, "https://web-mrud.vercel.app/today"));
    assert!(call(&window, "https://web-mrud.vercel.app/study?subject=x"));
    assert!(!call(&window, "https://evil.example/today"));
    assert!(!call(&window, "http://web-mrud.vercel.app/today"));
    // SRM's page opens in a window of its own, which may ask for nothing.
    let srm = WebviewWindowBuilder::new(&app, "srm", Default::default()).build().unwrap();
    assert!(!call(&srm, "https://academia.srmist.edu.in/"));
    assert!(!call(&srm, "https://web-mrud.vercel.app/today"));
}
