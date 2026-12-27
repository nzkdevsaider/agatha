mod server;
mod updates;

use std::thread;

use tauri::{webview::NewWindowResponse, AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_opener::OpenerExt;

const DEV_URL: &str = "http://127.0.0.1:5173";
const MAIN_WINDOW: &str = "main";

fn open_window(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let url = if tauri::is_dev() {
        DEV_URL.to_string()
    } else {
        format!("http://127.0.0.1:{}", server::PORT)
    };
    let opener = app.clone();
    WebviewWindowBuilder::new(app, MAIN_WINDOW, WebviewUrl::External(url.parse()?))
        .title("Agatha")
        .inner_size(1280.0, 860.0)
        .min_inner_size(380.0, 600.0)
        .disable_drag_drop_handler()
        .on_new_window(move |url, _| {
            if let Err(error) = opener.opener().open_url(url.as_str(), None::<&str>) {
                eprintln!("Could not open {url}: {error}");
            }
            NewWindowResponse::Deny
        })
        .build()?;
    Ok(())
}

fn launch(app: AppHandle) {
    let started = if tauri::is_dev() {
        open_window(&app)
    } else {
        server::start(&app).and_then(|()| open_window(&app))
    };
    match started {
        Ok(()) if !tauri::is_dev() => updates::watch(app),
        Ok(()) => {}
        Err(error) => {
            app.dialog()
                .message(error.to_string())
                .title("Agatha could not start")
                .kind(MessageDialogKind::Error)
                .blocking_show();
            app.exit(1);
        }
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(server::Server::default())
        .setup(|app| {
            let handle = app.handle().clone();
            thread::spawn(move || launch(handle));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Agatha")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                server::stop(app);
            }
        });
}
