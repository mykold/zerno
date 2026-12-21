import { useMemo } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { orderedChannels } from "@/service"

/** Your channels in your order */
export function useChannelUrls(): AutomergeUrl[] {
  const { workspace } = useAppContext()
  const channels = useDocSelector(workspace, (d) => d.channels)
  const order = useDocSelector(workspace, (d) => d.order)
  return useMemo(() => orderedChannels(channels, order), [channels, order])
}
