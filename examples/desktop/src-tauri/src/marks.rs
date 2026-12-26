//! Empty files next to the data, they remember something between two starts

use std::{fs, path::PathBuf};

use tauri::{AppHandle, Manager};

use crate::error::Result;

fn path(app: &AppHandle, name: &str) -> Result<PathBuf> {
    Ok(app.path().app_local_data_dir()?.join(name))
}

pub fn add(app: &AppHandle, name: &str) -> Result {
    Ok(fs::write(path(app, name)?, "")?)
}

/// Whether the mark was there
pub fn take(app: &AppHandle, name: &str) -> bool {
    path(app, name).is_ok_and(|path| fs::remove_file(path).is_ok())
}

/// Whether nobody asked about `name` before
pub fn is_first(app: &AppHandle, name: &str) -> bool {
    let is_new = path(app, name).is_ok_and(|path| !path.exists());
    is_new && add(app, name).is_ok()
}
