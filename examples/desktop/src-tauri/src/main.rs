#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod icon;
mod update;

use std::{fs, path::PathBuf};

use tauri::{
    AppHandle, Manager, Url, Webview, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::{Color, NewWindowResponse},
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_window_state::StateFlags;
use tauri_winrt_notification::Toast;

type Result<T = ()> = std::result::Result<T, Box<dyn std::error::Error>>;

const SITE: &str = "https://zerno.mykold.xyz";
const HIDDEN: &str = "--hidden";

// The defaults of wry are lost with our own. The sound of a message plays
// before the first click, and a hidden window goes on receiving
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,IntensiveWakeUpThrottling \
    --autoplay-policy=no-user-gesture-required \
    --disable-background-timer-throttling \
    --disable-backgrounding-occluded-windows \
    --disable-renderer-backgrounding";

/// Another address only while developing: the site can call the commands
fn site() -> Url {
    let mut site = SITE.to_string();
    if cfg!(debug_assertions) {
        site = std::env::var("ZERNO_URL").unwrap_or(site);
    }
    site.parse().expect("the address of the site is broken")
}

// MARK: The window

fn window(app: &AppHandle) -> WebviewWindow {
    app.get_webview_window("main").expect("there is no window")
}

/// Without it the page takes itself for visible in a hidden window, and
/// neither tells about messages nor leaves them unread
fn match_page_to(window: &WebviewWindow) {
    let page: &Webview = window.as_ref();
    let is_shown = window.is_visible().unwrap_or(true);
    let is_minimized = window.is_minimized().unwrap_or(false);
    if is_shown && !is_minimized {
        let _ = page.show();
    } else {
        let _ = page.hide();
    }
}

fn show(app: &AppHandle) {
    let window = window(app);
    let _ = window.show();
    let _ = window.unminimize();
    match_page_to(&window);
    let _ = window.set_focus();
}

/// Goes to a path of the site without loading it again
fn open_path(app: &AppHandle, path: &str) {
    let path = serde_json::json!(path);
    let event = format!("new CustomEvent('zerno:open', {{ detail: {path} }})");
    let _ = window(app).eval(format!("window.dispatchEvent({event})"));
}

/// Anyone can send a link, so only to where a browser or a mail app goes
fn open_outside(url: &Url) {
    if !["http", "https", "mailto"].contains(&url.scheme()) {
        return;
    }
    if let Err(error) = tauri_plugin_opener::open_url(url.as_str(), None::<&str>) {
        eprintln!("could not open a link: {error}");
    }
}

fn create_window(app: &AppHandle) -> Result {
    let mut browser_args = BROWSER_ARGS.to_string();
    if cfg!(debug_assertions) {
        browser_args += " --remote-debugging-port=9333";
    }
    let site = site();
    let (inside, handle) = (site.origin(), app.clone());

    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(site.clone()))
        .title("Zerno")
        .inner_size(1100.0, 760.0)
        .min_inner_size(360.0, 480.0)
        .center()
        .visible(false)
        .background_color(Color(20, 20, 20, 255))
        .additional_browser_args(&browser_args)
        // Or files could not be dropped on the page
        .disable_drag_drop_handler()
        .on_navigation(move |url| {
            let is_page = ["http", "https"].contains(&url.scheme());
            if !is_page || url.origin() == site.origin() {
                return true;
            }
            open_outside(url);
            false
        })
        .on_new_window(move |url, _| {
            if url.origin() == inside {
                open_path(&handle, &url.as_str()[inside.ascii_serialization().len()..]);
            } else {
                open_outside(&url);
            }
            NewWindowResponse::Deny
        })
        .build()?;
    match_page_to(&window);

    let handle = app.clone();
    window.clone().on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let _ = window.hide();
            match_page_to(&window);
            if is_first(&handle, "closed") {
                let text = "Close it with a right click on its icon next to the clock";
                let _ = show_toast(&handle, "Zerno still receives messages", text, None);
            }
        }
        WindowEvent::Resized(_) => match_page_to(&window),
        WindowEvent::Focused(true) => set_unread(&handle, false),
        _ => {}
    });
    Ok(())
}

// MARK: Marks on the disk

fn mark(app: &AppHandle, name: &str) -> Option<PathBuf> {
    Some(app.path().app_local_data_dir().ok()?.join(name))
}

/// Whether this is the first time that it asks about `name`
fn is_first(app: &AppHandle, name: &str) -> bool {
    let Some(mark) = mark(app, name) else {
        return false;
    };
    !mark.exists() && fs::write(mark, "").is_ok()
}

// MARK: Notifications

fn show_toast(app: &AppHandle, title: &str, body: &str, path: Option<String>) -> Result {
    // Windows shows them only for an app with a shortcut, which an installed
    // one has
    let mut id = app.config().identifier.as_str();
    if cfg!(debug_assertions) {
        id = Toast::POWERSHELL_APP_ID;
    }
    let app = app.clone();
    // The page plays the sound
    let toast = Toast::new(id).title(title).text1(body).sound(None);
    let toast = toast.on_activated(move |_| {
        show(&app);
        if let Some(path) = &path {
            open_path(&app, path);
        }
        Ok(())
    });
    Ok(toast.show()?)
}

/// A dot on the icons in the tray and in the taskbar
fn set_unread(app: &AppHandle, is_unread: bool) {
    let Some(icon) = app.default_window_icon() else {
        return;
    };
    let mut overlay = None;
    let mut tray_icon = icon.clone().to_owned();
    if is_unread {
        overlay = Some(icon::dot());
        tray_icon = icon::with_dot(icon);
    }
    let _ = window(app).set_overlay_icon(overlay);
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_icon(Some(tray_icon));
    }
}

// MARK: What the site can call

#[tauri::command]
fn notify(
    app: AppHandle,
    title: String,
    body: String,
    path: Option<String>,
) -> std::result::Result<(), String> {
    show_toast(&app, &title, &body, path).map_err(|e| e.to_string())
}

#[tauri::command]
fn mark_unread(app: AppHandle) {
    set_unread(&app, true);
}

#[tauri::command]
fn autostart(app: AppHandle) -> std::result::Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
fn set_autostart(app: AppHandle, on: bool) -> std::result::Result<(), String> {
    let autolaunch = app.autolaunch();
    let result = if on {
        autolaunch.enable()
    } else {
        autolaunch.disable()
    };
    result.map_err(|e| e.to_string())
}

// MARK: Start

fn create_tray(app: &AppHandle) -> Result {
    let open = MenuItem::with_id(app, "open", "Open Zerno", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    TrayIconBuilder::with_id("main")
        .icon(app.default_window_icon().ok_or("there is no icon")?.clone())
        .tooltip(format!("Zerno {}", app.package_info().version))
        .menu(&Menu::with_items(app, &[&open, &quit])?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn start(app: &AppHandle) -> Result {
    if cfg!(debug_assertions) {
        let site = include_str!("../capabilities/site.json");
        let site = site.replace(SITE, self::site().as_str().trim_end_matches('/'));
        app.add_capability(site.replace("\"site\"", "\"developed-site\""))?;
    }
    fs::create_dir_all(app.path().app_local_data_dir()?)?;

    create_window(app)?;
    create_tray(app)?;
    if !cfg!(debug_assertions) && is_first(app, "autostart") {
        app.autolaunch().enable()?;
    }
    let is_hidden = std::env::args().any(|arg| arg == HIDDEN);
    if !update::was_installed(app) && !is_hidden {
        show(app);
    }
    update::keep_updated(app.clone());
    Ok(())
}

fn main() {
    let mut context = tauri::generate_context!();
    if cfg!(debug_assertions) {
        // Never the data of the installed app
        context.config_mut().identifier += ".dev";
    }

    // Shown only when it should be, not as it was last time
    let window_state = tauri_plugin_window_state::Builder::new()
        .with_state_flags(StateFlags::all() - StateFlags::VISIBLE)
        .build();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(window_state)
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .args([HIDDEN])
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            notify,
            mark_unread,
            autostart,
            set_autostart
        ])
        .setup(|app| start(app.handle()))
        .run(context)
        .expect("could not start");
}
