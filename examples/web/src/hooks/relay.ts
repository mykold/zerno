import { useSyncExternalStore } from "react"

import { useAppContext } from "@/app-context"
import type { Service } from "@/service"

function useRelays(getState: (relays: Service["relays"]) => boolean) {
  const { relays } = useAppContext().service

  return useSyncExternalStore(
    (onChange) => {
      const unsubscribes = relays.map((relay) =>
        relay.subscribe(() => onChange())
      )
      return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
    },
    () => getState(relays)
  )
}

/** Whether one of the relay endpoints has a live connection */
export function useRelayConnected() {
  return useRelays((relays) =>
    relays.some((relay) => relay.status === "connected")
  )
}

// Failed since the last connection; a first dial or a retry in between
// does not count as back online
const lost = new WeakSet<object>()

/** Whether every relay endpoint failed and none has connected since */
export function useRelayOffline() {
  return useRelays((relays) => {
    for (const relay of relays) {
      if (relay.status === "backoff" || relay.status === "closed") {
        lost.add(relay)
      }
      if (relay.status === "connected") lost.delete(relay)
    }
    return relays.length > 0 && relays.every((relay) => lost.has(relay))
  })
}
