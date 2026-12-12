import { useSyncExternalStore } from "react"
import { useRepo } from "@automerge/react/slim"

/** Whether the repo has a live connection to the relay */
export function useRelayConnected() {
  const repo = useRepo()

  return useSyncExternalStore(
    (onChange) => {
      repo.on("subduction-connection", onChange)
      return () => repo.off("subduction-connection", onChange)
    },
    () => repo.isSubductionConnected()
  )
}
