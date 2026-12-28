//! The window with the site. Closing it only hides it, so that messages go on
//! coming

use tauri::{
    AppHandle, Manager, Url, Webview, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
    webview::{Color, NewWindowResponse},
};

use crate::{error::Result, marks, toast, tray};

pub const SITE: &str = "https://zerno.mykold.xyz";

// The defaults of wry are lost with our own. The sound of a message plays
// before the first click, and a hidden window goes on receiving
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,IntensiveWakeUpThrottling \
    --autoplay-policy=no-user-gesture-required \
    --disable-background-timer-throttling \
    --disable-backgrounding-occluded-windows \
    --disable-renderer-backgrounding";

/// Another address only while developing: the site can call our commands
pub fn site() -> Url {
    let mut site = SITE.to_string();
    if cfg!(debug_assertions) {
        site = std::env::var("ZERNO_URL").unwrap_or(site);
    }
    site.parse().expect("the address of the site is broken")
}

/// For the site: which build this is, that it has a store,
/// and a folder for models
fn build_info() -> serde_json::Value {
    serde_json::json!({
        "commit": option_env!("ZERNO_COMMIT").unwrap_or("dev"),
        "date": option_env!("ZERNO_DATE").and_then(|date| date.parse::<u64>().ok()),
        "hasModels": true,
    })
}

pub fn get(app: &AppHandle) -> WebviewWindow {
    app.get_webview_window("main").expect("there is no window")
}

pub fn show(app: &AppHandle) {
    let window = get(app);
    let _ = window.show();
    let _ = window.unminimize();
    match_page_to(&window);
    let _ = window.set_focus();
}

/// Tells the page something, the names are in `DesktopEvents` of `desktop.ts`
pub fn tell(app: &AppHandle, name: &str, detail: impl serde::Serialize) {
    let detail = serde_json::json!({ "detail": detail });
    let event = format!("new CustomEvent('zerno:{name}', {detail})");
    let _ = get(app).eval(format!("window.dispatchEvent({event})"));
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

/// Anyone can send a link, so only to where a browser or a mail app goes
fn open_outside(url: &Url) {
    if !["http", "https", "mailto"].contains(&url.scheme()) {
        return;
    }
    if let Err(error) = tauri_plugin_opener::open_url(url.as_str(), None::<&str>) {
        eprintln!("could not open a link: {error}");
    }
}

/// A link that would open a new window
fn open_link(app: &AppHandle, url: &Url) {
    let site = site().origin();
    if url.origin() == site {
        let path = &url.as_str()[site.ascii_serialization().len()..];
        tell(app, "open", path);
    } else {
        open_outside(url);
    }
}

/// Whether the window goes there itself: only to the pages of the site
fn stays_inside(url: &Url) -> bool {
    let is_page = ["http", "https"].contains(&url.scheme());
    if !is_page || url.origin() == site().origin() {
        return true;
    }
    open_outside(url);
    false
}

/// Hidden, `show` is a separate step
pub fn create(app: &AppHandle) -> Result {
    let mut browser_args = BROWSER_ARGS.to_string();
    if cfg!(debug_assertions) {
        browser_args += " --remote-debugging-port=9333";
    }

    let handle = app.clone();
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(site()))
        .title("Zerno")
        .inner_size(1100.0, 760.0)
        .min_inner_size(360.0, 480.0)
        .center()
        .visible(false)
        .initialization_script(format!("window.__ZERNO__ = {}", build_info()))
        .background_color(Color(20, 20, 20, 255))
        .additional_browser_args(&browser_args)
        // Or files could not be dropped on the page
        .disable_drag_drop_handler()
        .on_navigation(stays_inside)
        .on_new_window(move |url, _| {
            open_link(&handle, &url);
            NewWindowResponse::Deny
        })
        .build()?;
    match_page_to(&window);

    let handle = app.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            hide(&handle);
        }
        WindowEvent::Resized(_) => match_page_to(&get(&handle)),
        WindowEvent::Focused(true) => tray::set_unread(&handle, false),
        _ => {}
    });
    Ok(())
}

fn hide(app: &AppHandle) {
    let window = get(app);
    let _ = window.hide();
    match_page_to(&window);
    if marks::is_first(app, "closed") {
        let text = "Close it with a right click on its icon next to the clock";
        toast::say(app, "Zerno still receives messages", text);
    }
}
