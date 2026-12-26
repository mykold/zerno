//! Notifications of the system. A page in a hidden window cannot show its own

use tauri::AppHandle;

use crate::{error::Result, window};

/// A click opens the app, and `path` in it
#[tauri::command]
pub fn notify(app: AppHandle, title: String, body: String, path: Option<String>) -> Result {
    show(&app, &title, &body, path)
}

/// Something that the app itself has to say
pub fn say(app: &AppHandle, title: &str, body: &str) {
    if let Err(error) = show(app, title, body, None) {
        eprintln!("could not show a notification: {error}");
    }
}

fn open(app: &AppHandle, path: Option<&str>) {
    window::show(app);
    if let Some(path) = path {
        window::tell(app, "open", path);
    }
}

// Both are without a sound, the page plays its own

#[cfg(windows)]
fn show(app: &AppHandle, title: &str, body: &str, path: Option<String>) -> Result {
    use tauri_winrt_notification::Toast;

    // Windows shows them only for an app with a shortcut, which an installed
    // one has
    let mut id = app.config().identifier.as_str();
    if cfg!(debug_assertions) {
        id = Toast::POWERSHELL_APP_ID;
    }
    let app = app.clone();
    let toast = Toast::new(id).title(title).text1(body).sound(None);
    let toast = toast.on_activated(move |_| {
        open(&app, path.as_deref());
        Ok(())
    });
    Ok(toast.show()?)
}

#[cfg(target_os = "linux")]
fn show(app: &AppHandle, title: &str, body: &str, path: Option<String>) -> Result {
    use notify_rust::{Hint, Notification};

    let toast = Notification::new()
        .appname("Zerno")
        .icon("zerno")
        .summary(title)
        .body(body)
        .hint(Hint::SuppressSound(true))
        .action("default", "Open")
        .show()?;
    let app = app.clone();
    std::thread::spawn(move || {
        toast.wait_for_action(|action| {
            if action == "default" {
                open(&app, path.as_deref());
            }
        });
    });
    Ok(())
}
