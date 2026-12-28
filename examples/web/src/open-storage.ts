import { IndexedDBStorageAdapter } from "@automerge/automerge-repo-subduction-storage-indexeddb"

import { desktop } from "./lib/desktop.ts"
import { DesktopStorageAdapter } from "./lib/desktop-storage.ts"
import type { AppStorage } from "./service"
import { moveToDisk } from "./upgrades/move-to-disk.ts"

export async function openStorage(database: string): Promise<AppStorage> {
  const browser = new IndexedDBStorageAdapter({ database })
  if (!desktop.build) return browser

  const disk = new DesktopStorageAdapter()
  await moveToDisk({ database, browser, disk })
  return disk
}
