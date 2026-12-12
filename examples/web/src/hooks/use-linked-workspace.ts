import { useEffect, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"

import type { Service } from "@/service"

export function useLinkedWorkspace(service: Service): AutomergeUrl | undefined {
  const [url, setUrl] = useState<AutomergeUrl>()

  useEffect(() => {
    const hive = service.zerno.hive
    const checked = new Set<AutomergeUrl>()
    let isMounted = true
    let isRunning = false
    let isQueued = false

    const check = async () => {
      if (isRunning) {
        isQueued = true
        return
      }
      isRunning = true
      do {
        isQueued = false
        const found = await service.workspaces.findLinked(checked)
        if (found && isMounted) setUrl(found)
      } while (isQueued && isMounted)
      isRunning = false
    }

    check()
    hive.emitter.on("update", check)
    hive.networkAdapter.on("ingest-remote", check)
    return () => {
      isMounted = false
      hive.emitter.off("update", check)
      hive.networkAdapter.off("ingest-remote", check)
    }
  }, [service])

  return url
}
