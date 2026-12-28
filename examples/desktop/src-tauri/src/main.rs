//! The site in a window of its own. Here is only what a page cannot do:
//! staying in the tray, notifications of the system, opening at login, a file
//! for the data and updates of the app

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod error;
mod marks;
mod models;
mod store;
mod toast;
mod tray;
mod update;
mod window;

use std::fs;

use tauri::{AppHandle, Manager};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_window_state::StateFlags;

use crate::{error::Result, models::Models, store::Store};

/// How the system starts the app at login
const HIDDEN: &str = "--hidden";

fn start(app: &AppHandle) -> Result {
    if cfg!(debug_assertions) {
        allow_developed_site(app)?;
    }
    let data = app.path().app_local_data_dir()?;
    fs::create_dir_all(&data)?;
    app.manage(Store::open(&data.join("zerno.db"))?);
    app.manage(Models(data.join("models")));

    if !cfg!(debug_assertions) && marks::is_first(app, "autostart") {
        app.autolaunch().enable()?;
    }
    // Before the window, the page calls it as soon as it loads
    tray::create(app)?;
    window::create(app)?;

    let is_hidden = std::env::args().any(|arg| arg == HIDDEN);
    if !update::was_installed(app) && !is_hidden {
        window::show(app);
    }
    if !cfg!(debug_assertions) {
        update::keep_updated(app);
    }
    Ok(())
}

/// The commands are for the real site only, see `capabilities/site.json`
fn allow_developed_site(app: &AppHandle) -> Result {
    let site = include_str!("../capabilities/site.json")
        .replace(window::SITE, window::site().as_str().trim_end_matches('/'))
        .replace("\"site\"", "\"developed-site\"");
    Ok(app.add_capability(site)?)
}

fn main() {
    let mut context = tauri::generate_context!();
    if cfg!(debug_assertions) {
        // Never the data of the installed app
        context.config_mut().identifier += ".dev";
    }

    let autostart = tauri_plugin_autostart::Builder::new()
        .args([HIDDEN])
        .build();
    // Shown only when it should be, not as it was last time
    let window_state = tauri_plugin_window_state::Builder::new()
        .with_state_flags(StateFlags::all() - StateFlags::VISIBLE)
        .build();

    tauri::Builder::default()
        // A second start only shows the window of the first
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            window::show(app);
        }))
        .plugin(window_state)
        .plugin(autostart)
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            toast::notify,
            tray::mark_unread,
            tray::show_muted,
            tray::autostart,
            tray::set_autostart,
            store::store_list,
            store::store_load_prefix,
            store::store_load,
            store::store_save,
            store::store_swap,
            store::store_remove_prefix,
            models::models_list,
            models::models_load,
            models::models_save,
            models::models_remove
        ])
        .setup(|app| start(app.handle()).map_err(|error| error.to_string().into()))
        .run(context)
        .expect("could not start");
}
