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
