import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import {
  useDocSelector,
  useDocuments,
  useKeyhiveVersion,
  type DocHandle,
  type DocMap,
} from "zerno-react"

import { useAppContext } from "@/app-context"
import { isUnread } from "@/components/chat/timeline"
import { mentionsIn } from "@/lib/mentions"
import {
  useChannelAccounts,
  useDeviceOwners,
  useProfiles,
} from "@/hooks/accounts"
import {
  useChannelContent,
  useChannelContents,
  useChannelUrls,
  useSavedUrl,
} from "@/hooks/channels"
import { useVisible } from "@/hooks/browser"
import { useOpenPath } from "@/hooks/links"
import { useRelayOffline } from "@/hooks/relay"
import { channelPath, sharedNote } from "@/lib/channel-link"
import { saveFiles } from "@/lib/save-files"
import {
  compareMessages,
  NO_CONTENT,
  withAuthor,
  type ChannelContent,
  type Service,
  type ZernoChannel,
  type ZernoForwarded,
  type ZernoMessage,
  type ZernoMessageList,
  type ZernoProfile,
  type ZernoForwardedFile,
  type ZernoUnsentFile,
} from "@/service"

/** Message lists by the author keyhive knows, left out until it does */
function useMessageLists(listUrls: AutomergeUrl[]): DocMap<ZernoMessageList> {
  const { service } = useAppContext()
  const owners = useDeviceOwners()
  const version = useKeyhiveVersion()
  const [found, setFound] = useState(0)
  const [lists] = useDocuments<ZernoMessageList>(listUrls, { suspense: false })

  const byAuthor = useMemo(() => {
    const byAuthor: DocMap<ZernoMessageList> = new Map()
    for (const [listUrl, list] of lists) {
      const author = service.messages.author(listUrl)
      if (author) byAuthor.set(listUrl, withAuthor(list, author))
    }
    return byAuthor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, lists, found])

  useEffect(() => {
    const known = new Set(owners.values())
    const check = async (listUrl: AutomergeUrl, claimed: string) => {
      const accounts = [claimed, ...known]
      const author = await service.messages.findAuthor({ listUrl, accounts })
      return author !== byAuthor.get(listUrl)?.author
    }
    const checks: Promise<boolean>[] = []
    for (const [listUrl, { author }] of lists)
      checks.push(check(listUrl, author))
    Promise.all(checks)
      .then((isNew) => {
        if (isNew.includes(true)) setFound((found) => found + 1)
      })
      .catch(console.error)
  }, [service, lists, byAuthor, owners, version])

  return byAuthor
}

/** The newest list of everyone who writes in a channel */
export function useLatestLists(
  channelUrl: AutomergeUrl
): DocMap<ZernoMessageList> {
  const { messages } = useChannelContent(channelUrl) ?? NO_CONTENT
  const listUrls = useMemo(() => Object.values(messages), [messages])
  return useMessageLists(listUrls)
}

export function useMessages(messageLists: DocMap<ZernoMessageList>) {
  return useMemo(() => {
    const messages: ZernoMessage[] = []
    for (const list of messageLists.values()) messages.push(...list.messages)
    messages.sort(compareMessages)
    return messages
  }, [messageLists])
}

export function useChannelClock(channelUrl: AutomergeUrl): number {
  const lists = useLatestLists(channelUrl)

  return useMemo(() => {
    let clock = 0
    for (const list of lists.values()) {
      clock = Math.max(clock, list.clock)
    }
    return clock
  }, [lists])
}

// MARK: useSend

type SendArgs = Parameters<Service["messages"]["send"]>[0]

/** Sends into the channel as you, after all that came by then */
export function useSend(channel: DocHandle<ZernoChannel>) {
  const { service, account: author } = useAppContext()
  const clock = useChannelClock(channel.url)
  // Messages may arrive while files are being sent
  const clockRef = useRef(clock)
  useEffect(() => {
    clockRef.current = clock
  })

  return useCallback(
    (message: Pick<SendArgs, "content" | "replyTo" | "files" | "poll">) =>
      service.messages.send({
        ...message,
        channel,
        author,
        after: clockRef.current,
      }),
    [service, author, channel]
  )
}

// MARK: useUnread

const NOTHING_READ: Record<string /* Account id */, number> = {}

/** What this workspace has read of everyone in the channel */
export function useReadUntil(channelUrl: AutomergeUrl) {
  const { workspace } = useAppContext()
  const lastRead = useDocSelector(workspace, (d) => d.lastRead[channelUrl])
  return lastRead ?? NOTHING_READ
}

/** Messages from others newer than what this workspace has read of them */
export function useUnread(channelUrl: AutomergeUrl) {
  const { account } = useAppContext()
  const readUntil = useReadUntil(channelUrl)

  // Decrypts every channel's lists at startup; keep a count per
  // channel in the workspace if the sidebar gets slow
  const messageLists = useLatestLists(channelUrl)
  const messages = useMessages(messageLists)

  return useMemo(() => {
    const unread = messages.filter((message) =>
      isUnread(message, account, readUntil)
    )
    let hasMore = false
    for (const list of messageLists.values()) {
      if (!list.previous || list.messages.length === 0) continue
      const isAllUnread = list.messages.every((message) =>
        isUnread(message, account, readUntil)
      )
      if (isAllUnread) hasMore = true
    }
    return {
      count: unread.length,
      hasMore,
      isMentioned: unread.some((message) =>
        mentionsIn(message).includes(account)
      ),
    }
  }, [messages, messageLists, account, readUntil])
}

// MARK: useSeen

const MARK_READ_MS = 30_000

/**
 * Notes what you have read while the channel is open, and returns how many
 * messages you have not seen yet. Seen means that the newest message is on
 * screen in a visible tab
 */
export function useSeen(args: {
  channelUrl: AutomergeUrl
  messages: ZernoMessage[]
  readUntil: Record<string /* Account id */, number>
  isAtBottom: boolean
}): number {
  const { channelUrl, messages, readUntil, isAtBottom } = args
  const { service, workspace, account } = useAppContext()
  const isVisible = useVisible()
  const [seen, setSeen] = useState(readUntil)

  // What scrolling to the bottom has shown
  const latest = useMemo(() => {
    const latest: Record<string, number> = {}
    for (const { author, clock } of messages) {
      if (author !== account) latest[author] = clock
    }
    return latest
  }, [messages, account])
  if (isAtBottom && isVisible && seen !== latest) setSeen(latest)

  const seenRef = useRef(seen)
  useLayoutEffect(() => {
    seenRef.current = seen
  }, [seen])

  // A write stays in the workspace forever, so not one for every message
  useLayoutEffect(() => {
    const markRead = () =>
      service.channelList.markRead({
        workspace,
        channelUrl,
        until: seenRef.current,
      })
    const timer = setInterval(markRead, MARK_READ_MS)
    document.addEventListener("visibilitychange", markRead)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", markRead)
      markRead()
    }
  }, [service, workspace, channelUrl])

  return useMemo(
    () => messages.filter((message) => isUnread(message, account, seen)).length,
    [messages, account, seen]
  )
}

// MARK: useRecentChannels

export interface RecentChannel {
  channelUrl: AutomergeUrl
  channel: ZernoChannel
  content: ChannelContent
  /** The last few, oldest first */
  messages: ZernoMessage[]
  /** Not all that others wrote there is here yet */
  isLoading: boolean
}

const RECENT_MESSAGES = 3

/** Your channels, with the newest list of everyone in them */
function useNewestLists() {
  const channelUrls = useChannelUrls()
  const [channels] = useDocuments<ZernoChannel>(channelUrls, {
    suspense: false,
  })
  const contents = useChannelContents(channelUrls)
  const listUrls = useMemo(() => {
    const listUrls: AutomergeUrl[] = []
    for (const { messages } of contents.values()) {
      listUrls.push(...Object.values(messages))
    }
    return listUrls
  }, [contents])
  const lists = useMessageLists(listUrls)
  return { channels, contents, lists }
}

/** Your channels that are known, those with the newest messages first */
export function useRecentChannels(): RecentChannel[] {
  const { channels, contents, lists } = useNewestLists()

  return useMemo(() => {
    const recent: RecentChannel[] = []
    for (const [channelUrl, content] of contents) {
      const channel = channels.get(channelUrl)
      if (!channel) continue
      const listUrls = Object.values(content.messages)
      const messages: ZernoMessage[] = []
      for (const listUrl of listUrls) {
        const list = lists.get(listUrl)
        if (list) messages.push(...list.messages.slice(-RECENT_MESSAGES))
      }
      messages.sort(compareMessages)
      const isPending =
        Object.keys(content.missing).length > 0 ||
        listUrls.some((listUrl) => !lists.has(listUrl))
      recent.push({
        channelUrl,
        channel,
        content,
        messages: messages.slice(-RECENT_MESSAGES),
        isLoading: messages.length === 0 && isPending,
      })
    }
    const lastAt = ({ messages }: RecentChannel) =>
      messages.at(-1)?.createdAt ?? 0
    return recent.sort((a, b) => lastAt(b) - lastAt(a))
  }, [channels, contents, lists])
}

export interface ActiveChannel {
  channelUrl: AutomergeUrl
  channel: ZernoChannel
  lastMessageAt: number /* ms, 0 without messages */
}

/** Your channels, those where the account wrote last come first */
export function useChannelsByActivity(account: string): ActiveChannel[] {
  const { channels, contents, lists } = useNewestLists()

  return useMemo(() => {
    const active: ActiveChannel[] = []
    for (const [channelUrl, { messages }] of contents) {
      const channel = channels.get(channelUrl)
      if (!channel) continue
      let lastMessageAt = 0
      // One list for each of their devices
      for (const listUrl of Object.values(messages)) {
        const message = lists.get(listUrl)?.messages.at(-1)
        if (message?.author !== account) continue
        lastMessageAt = Math.max(lastMessageAt, message.createdAt)
      }
      active.push({ channelUrl, channel, lastMessageAt })
    }
    return active.sort((a, b) => b.lastMessageAt - a.lastMessageAt)
  }, [channels, contents, lists, account])
}

// MARK: useMessagePages

/** Pages of messages, older ones after `loadOlder`, or on their own with `all` */
export function useMessagePages(content: ChannelContent, { all = false } = {}) {
  const { messages: newestUrls, missing } = content
  const [older, setOlder] = useState<
    Record<string /* Device id */, AutomergeUrl[]>
  >({})

  const listUrls = useMemo(() => {
    const listUrls = Object.values(newestUrls)
    for (const pageUrls of Object.values(older)) listUrls.push(...pageUrls)
    return listUrls
  }, [newestUrls, older])
  const pages = useMessageLists(listUrls)

  const view = useMemo(() => {
    const messages: ZernoMessage[] = []
    const pageOf = new Map<string, AutomergeUrl>()
    const unopened = { ...missing }
    let frontier = -Infinity
    let next: { device: string; listUrl: AutomergeUrl } | undefined

    for (const [device, newestUrl] of Object.entries(newestUrls)) {
      let oldest: ZernoMessageList | undefined
      let isLoading = false
      let oldestClock = Infinity
      const loadedUrls = [newestUrl, ...(older[device] ?? [])]
      for (const listUrl of loadedUrls) {
        const page = pages.get(listUrl)
        if (!page) {
          isLoading = true
          break
        }
        oldest = page
        for (const message of page.messages) {
          messages.push(message)
          pageOf.set(message.id, listUrl)
          oldestClock = Math.min(oldestClock, message.clock)
        }
      }

      if (!oldest) {
        unopened[device] = newestUrl
        continue
      }
      if (!oldest.previous && !isLoading) continue
      if (oldestClock <= frontier) continue

      frontier = oldestClock
      next = undefined
      if (isLoading) continue
      // Any client can write pages that go round in a circle
      const listUrl = oldest.previous!
      if (!loadedUrls.includes(listUrl)) next = { device, listUrl }
    }

    messages.sort(compareMessages)
    const visible = messages.filter((message) => message.clock >= frontier)
    return {
      messages: visible,
      pageOf,
      unopened,
      hasOlder: frontier > -Infinity,
      isEmptyFrontier: frontier === Infinity,
      next,
    }
  }, [newestUrls, missing, older, pages])

  const { next } = view
  const loadOlder = useCallback(() => {
    if (!next) return
    setOlder((older) => {
      const loadedUrls = older[next.device] ?? []
      if (loadedUrls.includes(next.listUrl)) return older
      return { ...older, [next.device]: [...loadedUrls, next.listUrl] }
    })
  }, [next])

  // Nothing to show until the pages of a device reach their first message
  if ((all || view.isEmptyFrontier) && next) loadOlder()

  return {
    messages: view.messages,
    pages,
    pageOf: view.pageOf,
    unopened: view.unopened,
    hasOlder: view.hasOlder,
    loadOlder,
  }
}

// MARK: useLockedDevices

const LOCKED_CHECK_MS = 2000

/**
 * The devices whose messages are here without their keys. Those that are still
 * loading or being decrypted are not among them. Nothing tells when that
 * changes, so it asks while there is something to open
 */
export function useLockedDevices(
  unopened: Record<string /* Device id */, AutomergeUrl>
): string[] {
  const { service } = useAppContext()
  const [locked, setLocked] = useState<string[]>([])

  useEffect(() => {
    const devices = Object.keys(unopened)
    if (devices.length === 0) return
    const { documents } = service.zerno
    const timer = setInterval(() => {
      const next = devices.filter((id) => documents.isLocked(unopened[id]))
      setLocked((locked) => (locked.join() === next.join() ? locked : next))
    }, LOCKED_CHECK_MS)
    return () => clearInterval(timer)
  }, [service, unopened])

  return useMemo(
    () => locked.filter((device) => device in unopened),
    [locked, unopened]
  )
}

// MARK: useNotSent

const NONE: ReadonlySet<string> = new Set()

/**
 * Your messages that no relay has yet, while none can be reached. With a
 * connection they are on their way
 */
export function useNotSent(): ReadonlySet<string> {
  const { outbox } = useAppContext().service
  const isOffline = useRelayOffline()
  return useSyncExternalStore(
    useCallback((onChange) => outbox.subscribe(onChange), [outbox]),
    () => (isOffline ? outbox.ids : NONE)
  )
}

// MARK: useSendCopies

/** Where a copy of the message comes from. A copy of a copy keeps the first */
function sourceOf(
  message: ZernoMessage,
  channelUrl: AutomergeUrl,
  profiles: Map<string /* Account id */, ZernoProfile>
): ZernoForwarded {
  // An object of one document cannot be put into another
  if (message.forwarded) return { ...message.forwarded }

  const source: ZernoForwarded = {
    author: message.author,
    createdAt: message.createdAt,
    channel: channelUrl,
    message: message.id,
  }
  // Not the name you gave them, only you see that one
  const name = profiles.get(message.author)?.name
  if (name) source.name = name
  return source
}

/** Sends copies: power is over a whole list, not over one message in it */
function useSendCopies() {
  const { service, account: author } = useAppContext()
  const profiles = useProfiles()

  return useCallback(
    async (args: {
      channel: DocHandle<ZernoChannel>
      fromUrl: AutomergeUrl
      messages: ZernoMessage[]
    }) => {
      const { channel, fromUrl, messages } = args
      for (const message of messages) {
        const files: (ZernoUnsentFile | ZernoForwardedFile)[] = []
        for (const file of message.files ?? []) {
          files.push(await service.files.forward(file))
        }
        await service.messages.send({
          channel,
          author,
          content: message.content.val,
          files: await saveFiles(service, channel, author, files),
          poll: message.poll,
          forwarded: sourceOf(message, fromUrl, profiles),
        })
      }
    },
    [service, author, profiles]
  )
}

// MARK: useForwardMessages

interface ForwardArgs {
  messages: ZernoMessage[]
  fromUrl: AutomergeUrl
  toUrls: AutomergeUrl[]
  comment: string
}

export function useForwardMessages() {
  const { service, account: author } = useAppContext()
  const sendCopies = useSendCopies()

  return useCallback(
    async ({ messages, fromUrl, toUrls, comment }: ForwardArgs) => {
      const toastId = toast.loading("Forwarding")
      try {
        for (const toUrl of toUrls) {
          const channel = await service.channels.find(toUrl)
          if (comment) {
            await service.messages.send({ channel, author, content: comment })
          }
          await sendCopies({ channel, fromUrl, messages })
        }
      } catch (e) {
        const description = (e as Error).message
        toast.error("Could not forward", { id: toastId, description })
        return
      }
      const label = messages.length === 1 ? "Message" : "Messages"
      toast.success(`${label} forwarded`, { id: toastId })
    },
    [service, author, sendCopies]
  )
}

// MARK: useOpenEvent

/** Goes to the message with the event, or to the event when there is none */
export function useOpenEvent() {
  const { service } = useAppContext()
  const accounts = useChannelAccounts()
  const navigate = useNavigate()

  return async (channelUrl: AutomergeUrl, eventUrl: AutomergeUrl) => {
    const stop = new AbortController()
    try {
      const channel = await service.channels.find(channelUrl)
      for await (const { found } of service.messages.search({
        channels: [channel],
        accounts,
        matches: ({ content }) => sharedNote(content.val)?.noteUrl === eventUrl,
        signal: stop.signal,
      })) {
        const message = found.at(-1)?.message
        if (!message) continue
        navigate(channelPath({ channelUrl, messageId: message.id }))
        return
      }
      navigate(channelPath({ channelUrl, notes: eventUrl }))
    } catch (e) {
      toast.error("Could not open the event", {
        description: (e as Error).message,
      })
    } finally {
      stop.abort()
    }
  }
}

// MARK: useSaved

interface SavedMessage {
  id: string
  listUrl: AutomergeUrl
}

/** The id of the first message, however many times it was forwarded */
export function originalId({ id, forwarded }: ZernoMessage): string {
  return forwarded?.message ?? id
}

/** What you saved, by {@link originalId} */
export function useSavedMessages(): Map<string, SavedMessage> {
  const content = useChannelContent(useSavedUrl()) ?? NO_CONTENT
  const { messages, pageOf } = useMessagePages(content, { all: true })

  return useMemo(() => {
    const saved = new Map<string, SavedMessage>()
    for (const message of messages) {
      if (!message.forwarded) continue
      const listUrl = pageOf.get(message.id)!
      saved.set(originalId(message), { id: message.id, listUrl })
    }
    return saved
  }, [messages, pageOf])
}

export function useSaveMessages(fromUrl: AutomergeUrl) {
  const { service, workspace } = useAppContext()
  const openPath = useOpenPath()
  const sendCopies = useSendCopies()
  const saved = useSavedMessages()

  return useCallback(
    async (selected: ZernoMessage[]) => {
      const messages = selected.filter((m) => !saved.has(originalId(m)))
      if (messages.length === 0) {
        toast.info("Already saved")
        return
      }
      try {
        const channel = await service.channels.saved(workspace)
        await sendCopies({ channel, fromUrl, messages })
        const label =
          messages.length === 1 ? "Saved" : `${messages.length} messages saved`
        toast.success(label, {
          action: {
            label: "Open",
            onClick: () => openPath(channelPath({ channelUrl: channel.url })),
          },
        })
      } catch (e) {
        const description = (e as Error).message
        toast.error("Could not save", { description })
      }
    },
    [service, workspace, sendCopies, fromUrl, openPath, saved]
  )
}
