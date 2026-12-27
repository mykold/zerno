import { useSyncExternalStore } from "react"
import { useDevices, useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useOnlineDevices } from "@/hooks/presence"
import type { ZernoDevice } from "@/service"
import { changeSettings, onSettingsChange, settings } from "@/settings"

const DAY_MS = 86_400_000
const LATER_MS = 14 * DAY_MS

export interface OwnDevice {
  id: string
  name: string
  /** What the device wrote about itself */
  record: ZernoDevice
  isOnline: boolean
}

// A linked device that did not open Zerno yet has written nothing
const NO_RECORD: ZernoDevice = { kind: "desktop", name: "" }

/** The ones in use first */
function compareDevices(a: OwnDevice, b: OwnDevice): number {
  if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1
  const bySeen = (b.record.seen ?? 0) - (a.record.seen ?? 0)
  if (bySeen !== 0) return bySeen
  return (b.record.added ?? 0) - (a.record.added ?? 0)
}

/** The devices of your account: this one, and the others */
export function useOwnDevices(): { current?: OwnDevice; others: OwnDevice[] } {
  const { workspace, account, service } = useAppContext()
  const ids = useDevices(account)
  const records = useDocSelector(workspace, (d) => d.devices)
  const online = useOnlineDevices()

  let current: OwnDevice | undefined
  const others: OwnDevice[] = []
  for (const id of ids) {
    const record = records[id] ?? NO_RECORD
    const name = record.name || `Unnamed device ${id.slice(0, 6)}`
    if (id === service.zerno.identity.id) {
      current = { id, name, record, isOnline: true }
    } else {
      others.push({ id, name, record, isOnline: online.has(id) })
    }
  }
  others.sort(compareDevices)
  return { current, others }
}

// MARK: useIsTimeToLink

/** The account is a day old and has no other device, so it can get lost */
export function useIsTimeToLink(): boolean {
  const { workspace, account, service } = useAppContext()
  const ids = useDevices(account)
  const added = useDocSelector(
    workspace,
    (d) => d.devices[service.zerno.identity.id]?.added ?? 0
  )
  const isTime = useSyncExternalStore(
    onSettingsChange,
    () => Date.now() > Math.max(added + DAY_MS, settings.linkDeviceAfter)
  )
  return isTime && ids.length === 1
}

export function remindToLinkLater() {
  changeSettings({ linkDeviceAfter: Date.now() + LATER_MS })
}
