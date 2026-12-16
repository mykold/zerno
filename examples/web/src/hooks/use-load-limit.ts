import { useSyncExternalStore } from "react"

import { onSettingsChange, settings } from "@/settings"

/** The size up to which files load without a tap, in bytes */
export function useLoadLimit(): number {
  const limit = useSyncExternalStore(onSettingsChange, () => settings.loadLimit)
  return limit * 1024 * 1024
}
