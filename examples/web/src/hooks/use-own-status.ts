import { useSyncExternalStore } from "react"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useProfile } from "@/hooks/use-profiles"
import { useRelayConnected, useRelayOffline } from "@/hooks/use-relay-connected"

export type OwnStatus =
  "connecting" | "offline" | "typing" | "online" | "seen" | "hidden"

// MARK: Typing

let isTyping = false
const listeners = new Set<() => void>()

/** Called by what tells a channel that you are typing */
export function setOwnTyping(next: boolean) {
  isTyping = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// MARK: useOwnStatus

/** What others see of you right now: the first that applies */
export function useOwnStatus(): OwnStatus {
  const { workspace, account, service } = useAppContext()
  const privacy = useDocSelector(workspace, (d) => d.privacy)
  const seen = useProfile(account)?.seen
  const isConnected = useRelayConnected()
  const hasLostRelay = useRelayOffline()
  const isTypingNow = useSyncExternalStore(subscribe, () => isTyping)

  if (!isConnected) {
    const isOffline = hasLostRelay || service.relays.length === 0
    return isOffline ? "offline" : "connecting"
  }
  if (isTypingNow) return "typing"
  if (privacy?.online) return "online"
  if (privacy?.seen && seen) return "seen"
  return "hidden"
}
