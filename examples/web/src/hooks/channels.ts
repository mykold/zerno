import { useEffect, useMemo, useRef, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import {
  Power,
  useDocSelector,
  useDocument,
  useDocuments,
  useKeyhiveVersion,
  usePower,
} from "zerno-react"

import { useAppContext } from "@/app-context"
import {
  contentOf,
  orderedChannels,
  type ChannelContent,
  type IndexInfo,
  type ZernoChannel,
  type ZernoIndex,
  type ZernoShared,
} from "@/service"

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

// MARK: useChannelContents

type Indexes = Map<AutomergeUrl /* ZernoChannel */, IndexInfo[]>

function isSame(a: Indexes, b: Indexes): boolean {
  if (a.size !== b.size) return false
  for (const [url, indexes] of a) {
    const others = b.get(url)
    if (others?.length !== indexes.length) return false
    for (const [i, { url, accounts }] of indexes.entries()) {
      if (others[i].url !== url) return false
      if (others[i].accounts.size !== accounts.size) return false
    }
  }
  return true
}

/** What is in the channels, without those that are not known yet */
export function useChannelContents(
  urls: AutomergeUrl[]
): Map<AutomergeUrl, ChannelContent> {
  const { service } = useAppContext()
  const version = useKeyhiveVersion()
  const [channels] = useDocuments<ZernoChannel>(urls, { suspense: false })
  const [indexes, setIndexes] = useState<Indexes>(new Map())

  useEffect(() => {
    let isMounted = true
    const collect = async () => {
      const found: Indexes = new Map()
      for (const [url, channel] of channels) {
        found.set(url, await service.contents.indexes(channel))
      }
      if (!isMounted) return
      setIndexes((current) => (isSame(current, found) ? current : found))
    }
    collect().catch(console.error)
    return () => {
      isMounted = false
    }
  }, [service, channels, version])

  const partUrls = useMemo(() => {
    const partUrls: AutomergeUrl[] = []
    for (const { shared } of channels.values()) {
      if (shared) partUrls.push(shared)
    }
    for (const infos of indexes.values()) {
      for (const { url } of infos) partUrls.push(url)
    }
    return partUrls
  }, [channels, indexes])
  const [parts] = useDocuments<ZernoShared | ZernoIndex>(partUrls, {
    suspense: false,
  })

  return useMemo(() => {
    const contents = new Map<AutomergeUrl, ChannelContent>()
    for (const [url, channel] of channels) {
      const infos = indexes.get(url)
      if (!infos) continue
      const { shared } = channel
      contents.set(
        url,
        contentOf({
          channel,
          shared: shared && (parts.get(shared) as ZernoShared | undefined),
          indexes: infos,
          find: (url) => parts.get(url) as ZernoIndex | undefined,
        })
      )
    }
    return contents
  }, [channels, indexes, parts])
}

/** What is in the channel, `undefined` until it is known */
export function useChannelContent(
  url: AutomergeUrl | undefined
): ChannelContent | undefined {
  const urls = useMemo(() => (url ? [url] : []), [url])
  const contents = useChannelContents(urls)
  return url && contents.get(url)
}

// MARK: useChannelPower

/**
 * What you may do in the channel. The power over its document says only who
 * can read it and who administers it
 */
export function useChannelPower(url: AutomergeUrl): Power | null | undefined {
  const [channel] = useDocument<ZernoChannel>(url, { suspense: false })
  const power = usePower(url)
  const sharedPower = usePower(channel?.shared)
  if (!power || power.atLeast(Power.admin())) return power
  if (!channel) return undefined
  if (!channel.shared) return power // TODO(old-channels)
  return sharedPower
}

/** Whether you can write there, not before the channel is upgraded */
export function useCanWrite(url: AutomergeUrl): boolean {
  const { service } = useAppContext()
  const [channel] = useDocument<ZernoChannel>(url, { suspense: false })
  const power = useChannelPower(url)
  if (!channel || !service.channels.isCurrent(channel)) return false
  return power?.atLeast(Power.edit()) ?? false
}

// MARK: useReplacedChannels

/** Those of the channels that another one took the place of */
function useReplaced(urls: AutomergeUrl[]): AutomergeUrl[] {
  const [channels] = useDocuments<ZernoChannel>(urls, { suspense: false })
  // Two devices can upgrade a channel at once, and only one of the new ones
  // stays: the one that the old channel points to
  const oldUrls = useMemo(() => {
    const oldUrls: AutomergeUrl[] = []
    for (const { previous } of channels.values()) {
      if (previous) oldUrls.push(previous)
    }
    return oldUrls
  }, [channels])
  const [old] = useDocuments<ZernoChannel>(oldUrls, { suspense: false })

  return useMemo(() => {
    const replaced: AutomergeUrl[] = []
    for (const [url, { next, previous }] of channels) {
      const chosen = previous && old.get(previous)?.next
      if (next || (chosen && chosen !== url)) replaced.push(url)
    }
    return replaced
  }, [channels, old])
}

/** Goes on in the channels that took the place of yours */
export function useReplacedChannels() {
  const { service, workspace } = useAppContext()
  const replaced = useReplaced(useDocSelector(workspace, (d) => d.channels))
  // One run at a time, a change of the workspace starts the next one
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    if (replaced.length === 0) return
    queue.current = queue.current
      .then(async () => {
        for (const from of replaced) {
          const { url } = await service.channels.findCurrent(from)
          if (url === from) continue
          await service.workspaces.replaceChannel({ workspace, from, to: url })
        }
      })
      .catch((e: Error) => {
        toast.error("Could not open an upgraded channel", {
          id: "replaced",
          description: e.message,
        })
      })
  }, [service, workspace, replaced])
}

/** Moves an old link to the channel that took the place of this one */
export function useFollowLink(url: AutomergeUrl | undefined) {
  const { service } = useAppContext()
  const navigate = useNavigate()
  const [replaced] = useReplaced(useMemo(() => (url ? [url] : []), [url]))

  useEffect(() => {
    if (!replaced) return
    let isMounted = true
    service.channels
      .findCurrent(replaced)
      .then(({ url }) => {
        if (!isMounted || url === replaced) return
        const { search, hash } = location
        navigate(`/channels/${url}${search}${hash}`, { replace: true })
      })
      .catch(console.error)
    return () => {
      isMounted = false
    }
  }, [service, navigate, replaced])
}
