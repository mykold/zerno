import { useEffect, useState } from "react"
import type { AutomergeUrl } from "zerno-core"

import type { Service } from "@/service"

export function useLinkedWorkspace(service: Service): AutomergeUrl | undefined {
  const [url, setUrl] = useState<AutomergeUrl>()

  useEffect(() => {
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
    const unsubscribe = service.zerno.onKeyhiveChange(check)
    return () => {
      isMounted = false
      unsubscribe()
    }
  }, [service])

  return url
}
