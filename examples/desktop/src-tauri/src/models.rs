//! What makes text from voice messages: big files that the site downloads.
//! Not in the store, a file here can be found and deleted without the app

use std::{fs, path::PathBuf};

use tauri::{
    State,
    ipc::{Request, Response},
};

use crate::{
    error::{Error, Result},
    store::read_entries,
};

/// The folder, there is none until something is saved
pub struct Models(pub PathBuf);

/// While it is being written, no name from the site ends so
const PART: &str = ".part";

impl Models {
    /// The site names the file, so the name must not lead out of the folder
    fn path_of(&self, name: &str) -> Result<PathBuf> {
        let is_plain = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-';
        if name.is_empty() || !name.chars().all(is_plain) {
            return Err(Error::new("a model cannot have this name"));
        }
        Ok(self.0.join(name))
    }
}

/// The names with their sizes
#[tauri::command(async)]
pub fn models_list(models: State<Models>) -> Result<Vec<(String, u64)>> {
    let mut files = Vec::new();
    if !models.0.exists() {
        return Ok(files);
    }
    for file in fs::read_dir(&models.0)? {
        let file = file?;
        let name = file.file_name().to_string_lossy().into_owned();
        // What a crash left, or what somebody else put here
        if models.path_of(&name).is_ok() {
            files.push((name, file.metadata()?.len()));
        }
    }
    Ok(files)
}

#[tauri::command(async)]
pub fn models_load(models: State<Models>, name: String) -> Result<Response> {
    Ok(Response::new(fs::read(models.path_of(&name)?)?))
}

/// The file is there only when all of it is
#[tauri::command(async)]
pub fn models_save(models: State<Models>, request: Request) -> Result {
    fs::create_dir_all(&models.0)?;
    for (name, bytes) in read_entries(&request)? {
        let path = models.path_of(&name)?;
        let part = models.0.join(name + PART);
        fs::write(&part, bytes.unwrap_or_default())?;
        fs::rename(&part, &path)?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn models_remove(models: State<Models>, name: String) -> Result {
    Ok(fs::remove_file(models.path_of(&name)?)?)
}
