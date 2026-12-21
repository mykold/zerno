import { useMemo } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { orderedChannels } from "@/service"

/** The channel for what you save, `undefined` until you save something */
export function useSavedUrl(): AutomergeUrl | undefined {
  const { workspace } = useAppContext()
  return useDocSelector(workspace, (d) =>
    d.saved && d.channels.includes(d.saved) ? d.saved : undefined
  )
}

/** Your channels in your order, without the one for what you save */
export function useChannelUrls(): AutomergeUrl[] {
  const { workspace } = useAppContext()
  const channels = useDocSelector(workspace, (d) => d.channels)
  const order = useDocSelector(workspace, (d) => d.order)
  const saved = useSavedUrl()
  return useMemo(
    () => orderedChannels(channels, order).filter((url) => url !== saved),
    [channels, order, saved]
  )
}
