import { useDevices, useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useOnlineDevices } from "@/hooks/presence"
import type { ZernoDevice } from "@/service"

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
