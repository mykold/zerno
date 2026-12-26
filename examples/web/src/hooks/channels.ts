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
import { useShortcut } from "@/hooks/browser"
import { useSelectedChannelUrl } from "@/hooks/navigation"
import { channelPath } from "@/lib/channel-link"
import { POWERS } from "@/lib/powers"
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
    d.savedUrl && d.channelUrls.includes(d.savedUrl) ? d.savedUrl : undefined
  )
}

/** Your channels in your order, without the one for what you save */
export function useChannelUrls(): AutomergeUrl[] {
  const { workspace } = useAppContext()
  const channelUrls = useDocSelector(workspace, (d) => d.channelUrls)
  const order = useDocSelector(workspace, (d) => d.order)
  const savedUrl = useSavedUrl()
  return useMemo(
    () => orderedChannels(channelUrls, order).filter((url) => url !== savedUrl),
    [channelUrls, order, savedUrl]
  )
}

// Longer than the others, or it is gone before you notice the mistake
export const UNDO_MS = 8000

/** Takes a channel out of the sidebar, with a way to take it back */
export function useCloseChannel() {
  const { service, workspace } = useAppContext()
  const navigate = useNavigate()
  const selectedUrl = useSelectedChannelUrl()

  return async (args: { channelUrl: AutomergeUrl; name?: string }) => {
    const { channelUrl, name } = args
    const isOpen = selectedUrl === channelUrl
    const place = await service.channelList.close({ workspace, channelUrl })
    if (isOpen) navigate("/")

    const undo = async () => {
      await service.channelList.reopen({ workspace, channelUrl, place })
      if (isOpen) navigate(channelPath({ channelUrl }))
    }
    toast(name === undefined ? "Channel closed" : `#${name} closed`, {
      description: "You are still a member",
      duration: UNDO_MS,
      action: { label: "Undo", onClick: undo },
    })
  }
}

/** The keys that go from channel to channel, in the order of the sidebar */
export function useChannelShortcuts() {
  const { service, workspace, account } = useAppContext()
  const navigate = useNavigate()
  const channelUrls = useChannelUrls()
  const selectedUrl = useSelectedChannelUrl()

  /** The others, from the next one on and round to the beginning */
  const from = (step: 1 | -1): AutomergeUrl[] => {
    const urls = step === 1 ? channelUrls : channelUrls.toReversed()
    const at = selectedUrl ? urls.indexOf(selectedUrl) : -1
    return [...urls.slice(at + 1), ...urls.slice(0, Math.max(at, 0))]
  }
  const go = (channelUrl: AutomergeUrl | undefined) => {
    if (channelUrl) navigate(channelPath({ channelUrl }))
  }
  const goUnread = async (step: 1 | -1) => {
    const { lastRead } = workspace.fullDoc()
    for (const channelUrl of from(step)) {
      const channel = service.zerno.documents.get<ZernoChannel>(channelUrl)
      if (!channel) continue
      const newest = await service.messages.newestOfOthers(channel, account)
      const read = lastRead[channelUrl] ?? {}
      const isUnread = Object.entries(newest).some(
        ([author, clock]) => clock > (read[author] ?? 0)
      )
      if (isUnread) return go(channelUrl)
    }
  }

  useShortcut("previousChannel", () => go(from(-1)[0]))
  useShortcut("nextChannel", () => go(from(1)[0]))
  useShortcut("previousUnread", () => void goUnread(-1))
  useShortcut("nextUnread", () => void goUnread(1))
}

// MARK: useChannelContents

type Indexes = Map<AutomergeUrl /* ZernoChannel */, IndexInfo[]>

function isSame(a: Indexes, b: Indexes): boolean {
  if (a.size !== b.size) return false
  for (const [channelUrl, indexes] of a) {
    const others = b.get(channelUrl)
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
  channelUrls: AutomergeUrl[]
): Map<AutomergeUrl, ChannelContent> {
  const { service } = useAppContext()
  const version = useKeyhiveVersion()
  const [channels] = useDocuments<ZernoChannel>(channelUrls, {
    suspense: false,
  })
  const [indexes, setIndexes] = useState<Indexes>(new Map())

  useEffect(() => {
    let isMounted = true
    const collect = async () => {
      const found: Indexes = new Map()
      for (const [channelUrl, channel] of channels) {
        found.set(channelUrl, await service.contents.indexes(channel))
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
    for (const [channelUrl, channel] of channels) {
      const infos = indexes.get(channelUrl)
      if (!infos) continue
      const { shared } = channel
      contents.set(
        channelUrl,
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
  channelUrl: AutomergeUrl | undefined
): ChannelContent | undefined {
  const channelUrls = useMemo(
    () => (channelUrl ? [channelUrl] : []),
    [channelUrl]
  )
  const contents = useChannelContents(channelUrls)
  return channelUrl && contents.get(channelUrl)
}

// MARK: useChannelPower

/**
 * What you may do in the channel. The power over its document says only who
 * can read it and who administers it
 */
export function useChannelPower(
  channelUrl: AutomergeUrl
): Power | null | undefined {
  const [channel] = useDocument<ZernoChannel>(channelUrl, { suspense: false })
  const power = usePower(channelUrl)
  const sharedPower = usePower(channel?.shared)
  if (!power || power.atLeast(Power.admin())) return power
  if (!channel) return undefined
  if (!channel.shared) return power // TODO(old-channels)
  return sharedPower
}

/** Whether you can write there, not before the channel is upgraded */
export function useCanWrite(channelUrl: AutomergeUrl): boolean {
  const { service } = useAppContext()
  const [channel] = useDocument<ZernoChannel>(channelUrl, { suspense: false })
  const power = useChannelPower(channelUrl)
  if (!channel || !service.channels.isCurrent(channel)) return false
  return power?.atLeast(Power.edit()) ?? false
}

export function useIsAdmin(channelUrl: AutomergeUrl): boolean {
  return useChannelPower(channelUrl)?.atLeast(Power.admin()) ?? false
}

/** The powers that you can give to others, the lowest first */
export function useAllowedPowers(channelUrl: AutomergeUrl) {
  const power = useChannelPower(channelUrl)
  return POWERS.filter(({ level }) => power && power.level >= level)
}

/** The power to give: the highest that suits, until you pick another one */
export function usePickedPower(
  channelUrl: AutomergeUrl,
  { withoutAdmin = false } = {}
) {
  const allowed = useAllowedPowers(channelUrl)
  const [picked, setPicked] = useState<string>()
  const preset = allowed.findLast(
    ({ value }) => !withoutAdmin || value !== "admin"
  )
  return [picked ?? preset?.value, setPicked] as const
}

/** Whose power you can change: an admin manages everyone but the owner */
export function useCanManage(
  channelUrl: AutomergeUrl
): (member: string /* Account id */) => boolean {
  const { account } = useAppContext()
  const [channel] = useDocument<ZernoChannel>(channelUrl, { suspense: true })
  const canWrite = useCanWrite(channelUrl)
  const isAdmin = useIsAdmin(channelUrl)

  return (member) => {
    if (member === account || member === channel.owner) return false
    return canWrite && isAdmin
  }
}

// MARK: useReplacedChannels

/** Those of the channels that another one took the place of */
function useReplaced(channelUrls: AutomergeUrl[]): AutomergeUrl[] {
  const [channels] = useDocuments<ZernoChannel>(channelUrls, {
    suspense: false,
  })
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
    const replacedUrls: AutomergeUrl[] = []
    for (const [channelUrl, { next, previous }] of channels) {
      const chosenUrl = previous && old.get(previous)?.next
      if (next || (chosenUrl && chosenUrl !== channelUrl)) {
        replacedUrls.push(channelUrl)
      }
    }
    return replacedUrls
  }, [channels, old])
}

/** Goes on in the channels that took the place of yours */
export function useReplacedChannels() {
  const { service, workspace } = useAppContext()
  const replacedUrls = useReplaced(
    useDocSelector(workspace, (d) => d.channelUrls)
  )
  // One run at a time, a change of the workspace starts the next one
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    if (replacedUrls.length === 0) return
    queue.current = queue.current
      .then(async () => {
        for (const fromUrl of replacedUrls) {
          const { url: toUrl } = await service.channels.findCurrent(fromUrl)
          if (toUrl === fromUrl) continue
          await service.channelList.replace({ workspace, fromUrl, toUrl })
        }
      })
      .catch((e: Error) => {
        toast.error("Could not open an upgraded channel", {
          id: "replaced",
          description: e.message,
        })
      })
  }, [service, workspace, replacedUrls])
}

/** Moves an old link to the channel that took the place of this one */
export function useFollowLink(channelUrl: AutomergeUrl | undefined) {
  const { service } = useAppContext()
  const navigate = useNavigate()
  const [replacedUrl] = useReplaced(
    useMemo(() => (channelUrl ? [channelUrl] : []), [channelUrl])
  )

  useEffect(() => {
    if (!replacedUrl) return
    let isMounted = true
    service.channels
      .findCurrent(replacedUrl)
      .then(({ url: currentUrl }) => {
        if (!isMounted || currentUrl === replacedUrl) return
        const { pathname, search, hash } = location
        const path = pathname.replace(replacedUrl, currentUrl)
        navigate(`${path}${search}${hash}`, { replace: true })
      })
      .catch(console.error)
    return () => {
      isMounted = false
    }
  }, [service, navigate, replacedUrl])
}
