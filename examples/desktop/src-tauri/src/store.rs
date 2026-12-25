//! What subduction and keyhive keep, in one SQLite file instead of the
//! database of the browser

use std::{
    path::Path,
    sync::{Mutex, MutexGuard},
};

use rusqlite::{Connection, OptionalExtension, params};
use tauri::{
    AppHandle, Manager,
    ipc::{InvokeBody, Request, Response},
};

type Answer<T> = std::result::Result<T, String>;

pub struct Store(Mutex<Connection>);

impl Store {
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        let db = Connection::open(path)?;
        db.pragma_update(None, "journal_mode", "WAL")?;
        // A crash of the app loses nothing, one of the computer the last moment
        db.pragma_update(None, "synchronous", "NORMAL")?;
        db.execute(
            "CREATE TABLE IF NOT EXISTS entries (key TEXT PRIMARY KEY, value BLOB NOT NULL)",
            (),
        )?;
        Ok(Self(Mutex::new(db)))
    }
}

fn lock(app: &AppHandle) -> MutexGuard<'_, Connection> {
    app.state::<Store>()
        .inner()
        .0
        .lock()
        .expect("the store is broken")
}

fn say(error: impl ToString) -> String {
    error.to_string()
}

/// Everything after the last key that starts with `prefix`
fn end_of(prefix: &str) -> String {
    format!("{prefix}{}", char::MAX)
}

// MARK: Entries as bytes, the other side is `desktop-storage.ts`

/// The length of a value that is not there
const NONE: u32 = u32::MAX;

fn write_entry(bytes: &mut Vec<u8>, key: &str, value: Option<&[u8]>) {
    bytes.extend((key.len() as u32).to_le_bytes());
    bytes.extend(key.as_bytes());
    let length = value.map_or(NONE, |value| value.len() as u32);
    bytes.extend(length.to_le_bytes());
    bytes.extend(value.unwrap_or_default());
}

fn take<'a>(bytes: &mut &'a [u8], length: usize) -> Answer<&'a [u8]> {
    let (taken, rest) = bytes.split_at_checked(length).ok_or("entries are cut")?;
    *bytes = rest;
    Ok(taken)
}

fn take_length(bytes: &mut &[u8]) -> Answer<u32> {
    let length = take(bytes, 4)?.try_into().map_err(say)?;
    Ok(u32::from_le_bytes(length))
}

type Entry = (String, Option<Vec<u8>>);

fn read_entries(request: &Request) -> Answer<Vec<Entry>> {
    let body = match request.body() {
        InvokeBody::Raw(bytes) => bytes.clone(),
        InvokeBody::Json(bytes) => serde_json::from_value(bytes.clone()).map_err(say)?,
    };
    let mut bytes = body.as_slice();
    let mut entries = Vec::new();
    while !bytes.is_empty() {
        let length = take_length(&mut bytes)? as usize;
        let key = String::from_utf8(take(&mut bytes, length)?.to_vec()).map_err(say)?;
        let value = match take_length(&mut bytes)? {
            NONE => None,
            length => Some(take(&mut bytes, length as usize)?.to_vec()),
        };
        entries.push((key, value));
    }
    Ok(entries)
}

// MARK: What the site can call

#[tauri::command(async)]
pub fn store_list(app: AppHandle, prefix: String) -> Answer<Vec<String>> {
    let db = lock(&app);
    let sql = "SELECT key FROM entries WHERE key >= ?1 AND key < ?2 ORDER BY key";
    let mut query = db.prepare_cached(sql).map_err(say)?;
    let keys = query.query_map([&prefix, &end_of(&prefix)], |row| row.get(0));
    keys.map_err(say)?.collect::<Result<_, _>>().map_err(say)
}

#[tauri::command(async)]
pub fn store_load_prefix(app: AppHandle, prefix: String) -> Answer<Response> {
    let db = lock(&app);
    let sql = "SELECT key, value FROM entries WHERE key >= ?1 AND key < ?2 ORDER BY key";
    let mut query = db.prepare_cached(sql).map_err(say)?;
    let mut rows = query.query([&prefix, &end_of(&prefix)]).map_err(say)?;
    let mut bytes = Vec::new();
    while let Some(row) = rows.next().map_err(say)? {
        let key = row.get_ref(0).map_err(say)?.as_str().map_err(say)?;
        let value = row.get_ref(1).map_err(say)?.as_blob().map_err(say)?;
        write_entry(&mut bytes, key, Some(value));
    }
    Ok(Response::new(bytes))
}

#[tauri::command(async)]
pub fn store_load(app: AppHandle, keys: Vec<String>) -> Answer<Response> {
    let db = lock(&app);
    let mut bytes = Vec::new();
    for key in keys {
        let value = value_of(&db, &key)?;
        write_entry(&mut bytes, &key, value.as_deref());
    }
    Ok(Response::new(bytes))
}

/// Saves every entry or none, one without a value is removed
#[tauri::command(async)]
pub fn store_save(app: AppHandle, request: Request) -> Answer<()> {
    let entries = read_entries(&request)?;
    let mut db = lock(&app);
    save(&mut db, &entries)
}

/// Two entries with the same key: what should be there now, and what replaces it
#[tauri::command(async)]
pub fn store_swap(app: AppHandle, request: Request) -> Answer<bool> {
    let entries = read_entries(&request)?;
    let [(key, expected), replacement] = entries.as_slice() else {
        return Err("a swap takes two entries".into());
    };
    let mut db = lock(&app);
    if value_of(&db, key)? != *expected {
        return Ok(false);
    }
    save(&mut db, std::slice::from_ref(replacement))?;
    Ok(true)
}

#[tauri::command(async)]
pub fn store_remove_prefix(app: AppHandle, prefix: String) -> Answer<()> {
    let db = lock(&app);
    let sql = "DELETE FROM entries WHERE key >= ?1 AND key < ?2";
    db.execute(sql, [&prefix, &end_of(&prefix)]).map_err(say)?;
    // Deleted bytes stay in the file until it is written anew
    if prefix.is_empty() {
        let sql = "VACUUM; PRAGMA wal_checkpoint(TRUNCATE);";
        db.execute_batch(sql).map_err(say)?;
    }
    Ok(())
}

fn value_of(db: &Connection, key: &str) -> Answer<Option<Vec<u8>>> {
    let sql = "SELECT value FROM entries WHERE key = ?1";
    let mut query = db.prepare_cached(sql).map_err(say)?;
    query
        .query_row([key], |row| row.get(0))
        .optional()
        .map_err(say)
}

fn save(db: &mut Connection, entries: &[Entry]) -> Answer<()> {
    let transaction = db.transaction().map_err(say)?;
    for (key, value) in entries {
        let saved = match value {
            Some(value) => transaction.execute(
                "INSERT OR REPLACE INTO entries VALUES (?1, ?2)",
                params![key, value],
            ),
            None => transaction.execute("DELETE FROM entries WHERE key = ?1", [key]),
        };
        saved.map_err(say)?;
    }
    transaction.commit().map_err(say)
}
