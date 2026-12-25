use std::{fs, thread, time::Duration};

use tauri::{AppHandle, async_runtime};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::{Result, mark, window};

const CHECK_EVERY: Duration = Duration::from_secs(4 * 60 * 60);
const LOOK_EVERY: Duration = Duration::from_secs(30);
const INSTALLED: &str = "installed-hidden";

/// Whether an update started the app again, which nobody should notice
pub fn was_installed(app: &AppHandle) -> bool {
    mark(app, INSTALLED).is_some_and(|mark| fs::remove_file(mark).is_ok())
}

/// Updates the app itself. What it shows is the site, which updates on its own
pub fn keep_updated(app: AppHandle) {
    thread::spawn(move || {
        loop {
            if let Err(error) = async_runtime::block_on(update(&app)) {
                eprintln!("could not update: {error}");
            }
            thread::sleep(CHECK_EVERY);
        }
    });
}

async fn download(app: &AppHandle) -> Result<Option<(Update, Vec<u8>)>> {
    let Some(update) = app.updater()?.check().await? else {
        return Ok(None);
    };
    let bytes = update.download(|_, _| {}, || {}).await?;
    Ok(Some((update, bytes)))
}

async fn update(app: &AppHandle) -> Result {
    let Some((update, bytes)) = download(app).await? else {
        return Ok(());
    };
    // It closes the app and starts it again
    while window(app).is_visible()? {
        thread::sleep(LOOK_EVERY);
    }
    let mark = mark(app, INSTALLED).ok_or("there is no folder")?;
    fs::write(&mark, "")?;
    if let Err(error) = update.install(bytes) {
        fs::remove_file(mark)?;
        return Err(error.into());
    }
    Ok(())
}
