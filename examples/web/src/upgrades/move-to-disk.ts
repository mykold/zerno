import { deleteDatabase } from "../delete-data.ts"
import type { AppStorage } from "../service"

const MOVED_KEY = "zerno/moved"
const MOVED_AT_ONCE = 200

/** Desktop apps from before 2026-12-26 kept everything in the browser */
export async function moveToDisk(args: {
  database: string
  browser: AppStorage & { close(): Promise<void> }
  disk: AppStorage
}): Promise<void> {
  const { database, browser, disk } = args
  const [isMoved] = await disk.loadMany([MOVED_KEY])
  if (isMoved) return
  await copyAll(browser, disk)
  await disk.saveBatch([[MOVED_KEY, new Uint8Array([1])]])
  await browser.close()
  await deleteDatabase(database)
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
