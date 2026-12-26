//! Updates of the app itself. What it shows is the site, which has its own

use std::{thread, time::Duration};

use tauri::{AppHandle, async_runtime};
use tauri_plugin_updater::UpdaterExt;

use crate::{error::Result, marks, toast, window};

const CHECK_EVERY: Duration = Duration::from_secs(4 * 60 * 60);
const LOOK_EVERY: Duration = Duration::from_secs(30);
const INSTALLED: &str = "installed-hidden";
/// Set by `bundle.js`. An app that someone built is not replaced with ours
const IS_RELEASE: bool = option_env!("ZERNO_COMMIT").is_some();

static RUNNING: async_runtime::Mutex<()> = async_runtime::Mutex::const_new(());

/// Whether an update started the app again, which nobody should notice
pub fn was_installed(app: &AppHandle) -> bool {
    marks::take(app, INSTALLED)
}

pub fn keep_updated(app: &AppHandle) {
    if !IS_RELEASE {
        return;
    }
    let app = app.clone();
    thread::spawn(move || {
        loop {
            if let Err(error) = async_runtime::block_on(update(&app, |_, _| {})) {
                eprintln!("could not update: {error}");
            }
            thread::sleep(CHECK_EVERY);
        }
    });
}

/// From the menu, so it says what came out of it
pub fn check_now(app: &AppHandle) {
    let app = app.clone();
    thread::spawn(move || {
        let say = |title: &str, body: &str| toast::say(&app, title, body);
        if !IS_RELEASE {
            say("You built this app yourself", "It does not update itself");
            return;
        }
        if let Err(error) = async_runtime::block_on(update(&app, say)) {
            say("Could not check for updates", &error.to_string());
        }
    });
}

async fn update(app: &AppHandle, say: impl Fn(&str, &str)) -> Result {
    let when = "It installs by itself while the window is closed";
    let Ok(_running) = RUNNING.try_lock() else {
        say("A new version is on its way", when);
        return Ok(());
    };
    let Some(update) = app.updater()?.check().await? else {
        say("Zerno is up to date", "");
        return Ok(());
    };
    say("There is a new version", when);
    let bytes = update.download(|_, _| {}, || {}).await?;

    // It closes the app and starts it again
    while window::get(app).is_visible()? {
        thread::sleep(LOOK_EVERY);
    }
    marks::add(app, INSTALLED)?;
    if let Err(error) = update.install(bytes) {
        marks::take(app, INSTALLED);
        return Err(error.into());
    }
    Ok(())
}
