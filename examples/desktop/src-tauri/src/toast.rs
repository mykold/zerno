use tauri::AppHandle;

use crate::{Result, open_path};

fn open(app: &AppHandle, path: Option<&str>) {
    crate::show(app);
    if let Some(path) = path {
        open_path(app, path);
    }
}

/// Without a sound, the page plays its own. A click opens `path`
#[cfg(windows)]
pub fn show(app: &AppHandle, title: &str, body: &str, path: Option<String>) -> Result {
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

/// Without a sound, the page plays its own. A click opens `path`
#[cfg(target_os = "linux")]
pub fn show(app: &AppHandle, title: &str, body: &str, path: Option<String>) -> Result {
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
