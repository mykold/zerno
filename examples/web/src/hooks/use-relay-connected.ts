import { useSyncExternalStore } from "react"

import { useAppContext } from "@/app-context"

/** Whether one of the relay endpoints has a live connection */
export function useRelayConnected() {
  const { service } = useAppContext()

  return useSyncExternalStore(
    (onChange) => {
      const unsubscribes = service.relays.map((relay) =>
        relay.subscribe(() => onChange())
      )
      return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
    },
    () => service.relays.some((relay) => relay.status === "connected")
  )
}

// Failed since the last connection; a first dial or a retry in between
// does not count as back online
const lost = new WeakSet<object>()

/** Whether every relay endpoint failed and none has connected since */
export function useRelayOffline() {
  const { service } = useAppContext()

  return useSyncExternalStore(
    (onChange) => {
      const unsubscribes = service.relays.map((relay) =>
        relay.subscribe(() => onChange())
      )
      return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
    },
    () => {
      for (const relay of service.relays) {
        if (relay.status === "backoff" || relay.status === "closed") {
          lost.add(relay)
        }
        if (relay.status === "connected") lost.delete(relay)
      }
      return (
        service.relays.length > 0 &&
        service.relays.every((relay) => lost.has(relay))
      )
    }
  )
}
