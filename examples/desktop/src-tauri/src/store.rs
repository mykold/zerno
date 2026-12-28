//! What subduction and keyhive keep, in one SQLite file instead of the
//! database of the browser. The same table as in the storage of automerge-repo
//! for Node.js, `automerge-repo-subduction-storage-sqlite`

use std::{
    path::Path,
    sync::{Mutex, MutexGuard},
};

use rusqlite::{Connection, OptionalExtension, params};
use tauri::{
    State,
    ipc::{InvokeBody, Request, Response},
};

use crate::error::{Error, Result};

pub struct Store(Mutex<Connection>);

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        let db = Connection::open(path)?;
        db.pragma_update(None, "journal_mode", "WAL")?;
        // What is saved stays even after a power cut
        db.pragma_update(None, "synchronous", "FULL")?;
        db.execute(
            "CREATE TABLE IF NOT EXISTS entries (key TEXT PRIMARY KEY, value BLOB NOT NULL)",
            (),
        )?;
        Ok(Self(Mutex::new(db)))
    }

    fn db(&self) -> MutexGuard<'_, Connection> {
        self.0.lock().expect("the store is broken")
    }
}

/// Everything after the last key that starts with `prefix`
fn end_of(prefix: &str) -> String {
    format!("{prefix}{}", char::MAX)
}

// MARK: Entries as bytes, the other side is `desktop.ts`. Tauri would
// send them as JSON, where every byte is a number in a list

/// The length of a value that is not there
const NONE: u32 = u32::MAX;

fn write_entry(bytes: &mut Vec<u8>, key: &str, value: Option<&[u8]>) {
    bytes.extend((key.len() as u32).to_le_bytes());
    bytes.extend(key.as_bytes());
    let length = value.map_or(NONE, |value| value.len() as u32);
    bytes.extend(length.to_le_bytes());
    bytes.extend(value.unwrap_or_default());
}

fn take<'a>(bytes: &mut &'a [u8], length: usize) -> Result<&'a [u8]> {
    let (taken, rest) = bytes
        .split_at_checked(length)
        .ok_or(Error::new("entries are cut"))?;
    *bytes = rest;
    Ok(taken)
}

fn take_length(bytes: &mut &[u8]) -> Result<u32> {
    let length = take(bytes, 4)?.try_into()?;
    Ok(u32::from_le_bytes(length))
}

type Entry = (String, Option<Vec<u8>>);

pub fn read_entries(request: &Request) -> Result<Vec<Entry>> {
    let body = match request.body() {
        InvokeBody::Raw(bytes) => bytes.clone(),
        InvokeBody::Json(bytes) => serde_json::from_value(bytes.clone())?,
    };
    let mut bytes = body.as_slice();
    let mut entries = Vec::new();
    while !bytes.is_empty() {
        let length = take_length(&mut bytes)? as usize;
        let key = String::from_utf8(take(&mut bytes, length)?.to_vec())?;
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
pub fn store_list(store: State<Store>, prefix: String) -> Result<Vec<String>> {
    let db = store.db();
    let sql = "SELECT key FROM entries WHERE key >= ?1 AND key < ?2 ORDER BY key";
    let mut query = db.prepare_cached(sql)?;
    let mut rows = query.query([&prefix, &end_of(&prefix)])?;
    let mut keys = Vec::new();
    while let Some(row) = rows.next()? {
        keys.push(row.get(0)?);
    }
    Ok(keys)
}

#[tauri::command(async)]
pub fn store_load_prefix(store: State<Store>, prefix: String) -> Result<Response> {
    let db = store.db();
    let sql = "SELECT key, value FROM entries WHERE key >= ?1 AND key < ?2 ORDER BY key";
    let mut query = db.prepare_cached(sql)?;
    let mut rows = query.query([&prefix, &end_of(&prefix)])?;
    let mut bytes = Vec::new();
    while let Some(row) = rows.next()? {
        let key = row.get_ref(0)?.as_str()?;
        let value = row.get_ref(1)?.as_blob()?;
        write_entry(&mut bytes, key, Some(value));
    }
    Ok(Response::new(bytes))
}

#[tauri::command(async)]
pub fn store_load(store: State<Store>, keys: Vec<String>) -> Result<Response> {
    let db = store.db();
    let mut bytes = Vec::new();
    for key in keys {
        let value = value_of(&db, &key)?;
        write_entry(&mut bytes, &key, value.as_deref());
    }
    Ok(Response::new(bytes))
}

/// Saves every entry or none, one without a value is removed
#[tauri::command(async)]
pub fn store_save(store: State<Store>, request: Request) -> Result {
    let entries = read_entries(&request)?;
    let mut db = store.db();
    save(&mut db, &entries)
}

/// Two entries with the same key: what should be there now, and what replaces it
#[tauri::command(async)]
pub fn store_swap(store: State<Store>, request: Request) -> Result<bool> {
    let entries = read_entries(&request)?;
    let [(key, expected), replacement] = entries.as_slice() else {
        return Err(Error::new("a swap takes two entries"));
    };
    let mut db = store.db();
    if value_of(&db, key)? != *expected {
        return Ok(false);
    }
    save(&mut db, std::slice::from_ref(replacement))?;
    Ok(true)
}

#[tauri::command(async)]
pub fn store_remove_prefix(store: State<Store>, prefix: String) -> Result {
    let db = store.db();
    let sql = "DELETE FROM entries WHERE key >= ?1 AND key < ?2";
    db.execute(sql, [&prefix, &end_of(&prefix)])?;
    // Deleted bytes stay in the file until it is written anew
    if prefix.is_empty() {
        let sql = "VACUUM; PRAGMA wal_checkpoint(TRUNCATE);";
        db.execute_batch(sql)?;
    }
    Ok(())
}

fn value_of(db: &Connection, key: &str) -> Result<Option<Vec<u8>>> {
    let sql = "SELECT value FROM entries WHERE key = ?1";
    let mut query = db.prepare_cached(sql)?;
    Ok(query.query_row([key], |row| row.get(0)).optional()?)
}

fn save(db: &mut Connection, entries: &[Entry]) -> Result {
    let transaction = db.transaction()?;
    for (key, value) in entries {
        if let Some(value) = value {
            let sql = "INSERT OR REPLACE INTO entries VALUES (?1, ?2)";
            transaction.execute(sql, params![key, value])?;
        } else {
            transaction.execute("DELETE FROM entries WHERE key = ?1", [key])?;
        }
    }
    Ok(transaction.commit()?)
}
