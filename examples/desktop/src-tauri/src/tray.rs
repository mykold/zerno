//! The icon next to the clock, its menu and its red dot

use tauri::{
    AppHandle, Manager, State, Wry, include_image,
    menu::{CheckMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri_plugin_autostart::ManagerExt;

use crate::{error::Result, update, window};

/// The items that show how something is now
pub struct Checks {
    muted: CheckMenuItem<Wry>,
    autostart: CheckMenuItem<Wry>,
}

pub fn create(app: &AppHandle) -> Result {
    let item = |id, text| MenuItem::with_id(app, id, text, true, None::<&str>);
    let check = |id, text, is_on| CheckMenuItem::with_id(app, id, text, true, is_on, None::<&str>);

    let open = item("open", "Open Zerno")?;
    let settings = item("settings", "Settings")?;
    // The page knows it and tells once it has loaded
    let muted = check("muted", "Mute notifications", false)?;
    let autostart = check("autostart", "Open at login", app.autolaunch().is_enabled()?)?;
    let update = item("update", "Check for updates")?;
    // It would install the real app
    update.set_enabled(!cfg!(debug_assertions))?;
    let quit = item("quit", "Quit")?;

    let line = || PredefinedMenuItem::separator(app);
    let menu = Menu::with_items(
        app,
        &[
            &open,
            &settings,
            &line()?,
            &muted,
            &autostart,
            &line()?,
            &update,
            &quit,
        ],
    )?;
    app.manage(Checks { muted, autostart });

    TrayIconBuilder::with_id("main")
        .icon(include_image!("icons/tray.png"))
        .tooltip("Zerno")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            if let Err(error) = pick(app, event) {
                eprintln!("could not do it from the menu: {error}");
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                window::show(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

/// An item with a check mark has already changed it when this runs
fn pick(app: &AppHandle, event: MenuEvent) -> Result {
    let checks = app.state::<Checks>();
    match event.id().as_ref() {
        "open" => window::show(app),
        "settings" => {
            window::show(app);
            window::tell(app, "settings", ());
        }
        "muted" => window::tell(app, "muted", checks.muted.is_checked()?),
        "autostart" => {
            let is_on = checks.autostart.is_checked()?;
            set_autostart(app.clone(), checks, is_on)?;
            window::tell(app, "autostart", is_on);
        }
        "update" => update::check_now(app),
        "quit" => app.exit(0),
        _ => {}
    }
    Ok(())
}

/// A dot on the icons in the tray and in the taskbar
pub fn set_unread(app: &AppHandle, is_unread: bool) {
    let mut icon = include_image!("icons/tray.png");
    if is_unread {
        icon = include_image!("icons/tray-unread.png");
    }
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_icon(Some(icon));
    }
    #[cfg(windows)]
    {
        let badge = is_unread.then(|| include_image!("icons/badge.png"));
        let _ = window::get(app).set_overlay_icon(badge);
    }
}

// MARK: What the site can call

#[tauri::command]
pub fn mark_unread(app: AppHandle) {
    set_unread(&app, true);
}

#[tauri::command]
pub fn show_muted(checks: State<Checks>, is_muted: bool) -> Result {
    Ok(checks.muted.set_checked(is_muted)?)
}

#[tauri::command]
pub fn autostart(app: AppHandle) -> Result<bool> {
    Ok(app.autolaunch().is_enabled()?)
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, checks: State<Checks>, on: bool) -> Result {
    if on {
        app.autolaunch().enable()?;
    } else {
        app.autolaunch().disable()?;
    }
    Ok(checks.autostart.set_checked(on)?)
}
