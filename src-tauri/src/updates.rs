use std::{thread, time::Duration};

use tauri::AppHandle;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_updater::UpdaterExt;

use crate::server;

const CHECK_INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);

pub fn watch(app: AppHandle) {
    thread::spawn(move || loop {
        if let Err(error) = tauri::async_runtime::block_on(check(&app)) {
            eprintln!("Update check failed: {error}");
        }
        thread::sleep(CHECK_INTERVAL);
    });
}

async fn check(app: &AppHandle) -> tauri_plugin_updater::Result<()> {
    let exiting = app.clone();
    let updater = app
        .updater_builder()
        .on_before_exit(move || server::stop(&exiting))
        .build()?;
    let Some(update) = updater.check().await? else {
        return Ok(());
    };

    let accepted = app
        .dialog()
        .message(format!(
            "Agatha {} is available. Install it and restart?",
            update.version
        ))
        .title("Update available")
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Install".into(),
            "Later".into(),
        ))
        .blocking_show();
    if !accepted {
        return Ok(());
    }

    let package = match update.download(|_, _| {}, || {}).await {
        Ok(package) => package,
        Err(error) => {
            report_failure(app, "downloaded", &error);
            return Ok(());
        }
    };
    server::stop(app);
    if let Err(error) = update.install(package) {
        report_failure(app, "installed", &error);
    }
    app.restart()
}

fn report_failure(app: &AppHandle, action: &str, error: &tauri_plugin_updater::Error) {
    app.dialog()
        .message(format!("The update could not be {action}: {error}"))
        .title("Update failed")
        .blocking_show();
}
