import { changeSettings, settings } from "@/settings"

/** The address without what is the same for all of them */
export function storeName(url: string): string {
  return url.replace(/^https?:\/\//, "")
}

/** The answer is only for this device */
export function allowStore(url: string, isAllowed: boolean) {
  const fileStores = { ...settings.fileStores, [url]: isAllowed }
  changeSettings({ fileStores })
}
