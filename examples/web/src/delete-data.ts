import { desktop } from "./lib/desktop.ts"
import { deleteLargeFiles } from "./lib/sealed-files/folders.ts"
import { deleteBrowserFiles } from "./lib/speech/model-files.ts"

const DELETE_KEY = "zerno-web.delete"

// IndexedDB refuses to delete a database while the page holds it open, so the
// deletion is requested here and carried out on the next start-up
export function requestStorageDeletion() {
  localStorage.clear()
  localStorage.setItem(DELETE_KEY, "1")
  location.replace("/")
}

export async function deletePendingStorage(database: string) {
  if (!localStorage.getItem(DELETE_KEY)) return
  await deleteDatabase(database)
  const registration = await navigator.serviceWorker?.getRegistration()
  const subscription = await registration?.pushManager?.getSubscription()
  await subscription?.unsubscribe()
  if (desktop.build) await desktop.removePrefix("")
  if (desktop.build?.hasModels) {
    for (const [name] of await desktop.models.list()) {
      await desktop.models.remove(name)
    }
  }
  await deleteBrowserFiles()
  await deleteLargeFiles()
  localStorage.removeItem(DELETE_KEY)
}

export function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}
