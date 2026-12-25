import { IndexedDBStorageAdapter } from "@automerge/automerge-repo-subduction-storage-indexeddb"

import { deleteDatabase } from "./delete-data.ts"
import { desktop } from "./lib/desktop.ts"
import { DesktopStorageAdapter } from "./lib/desktop-storage.ts"
import type { AppStorage } from "./service"

const MOVED_KEY = "zerno/moved"
const MOVED_AT_ONCE = 200

export async function openStorage(database: string): Promise<AppStorage> {
  const browser = new IndexedDBStorageAdapter({ database })
  if (!desktop.build) return browser

  const disk = new DesktopStorageAdapter()
  // TODO(desktop-browser): delete it with `copyAll` once nobody is left whose
  // desktop app is from before 2026-12-26, which kept everything in the browser
  const [isMoved] = await disk.loadMany([MOVED_KEY])
  if (!isMoved) {
    await copyAll(browser, disk)
    await disk.saveBatch([[MOVED_KEY, new Uint8Array([1])]])
    await browser.close()
    await deleteDatabase(database)
  }
  return disk
}

/** Can be cut off anywhere, the next start copies everything again */
async function copyAll(from: AppStorage, to: AppStorage) {
  const keys = await from.list("")
  for (let i = 0; i < keys.length; i += MOVED_AT_ONCE) {
    const part = keys.slice(i, i + MOVED_AT_ONCE)
    const values = await from.loadMany(part)
    const entries: [string, Uint8Array][] = []
    for (const [j, key] of part.entries()) entries.push([key, values[j]!])
    await to.saveBatch(entries)
  }
}
