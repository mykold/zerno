import { useMemo } from "react"
import { useDocSelector, useDocuments, type DocHandle } from "zerno-react"

import type { ZernoChannel, ZernoMessageList } from "@/service"

export function useChannelClock(channel: DocHandle<ZernoChannel>): number {
  const heads = useDocSelector(channel, (d) => d.messages)
  const urls = useMemo(() => Object.values(heads), [heads])
  const [lists] = useDocuments<ZernoMessageList>(urls, { suspense: false })

  return useMemo(() => {
    let clock = 0
    for (const list of lists.values()) {
      clock = Math.max(clock, list.messages.at(-1)?.clock ?? 0)
    }
    return clock
  }, [lists])
}
