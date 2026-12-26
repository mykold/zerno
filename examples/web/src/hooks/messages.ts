import { useCallback, useEffect, useMemo, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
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
import { useDeviceOwners, useProfiles } from "@/hooks/accounts"
import {
  useChannelContent,
  useChannelContents,
  useChannelUrls,
  useSavedUrl,
} from "@/hooks/channels"
import { useOpenPath } from "@/hooks/links"
import { saveFiles } from "@/lib/save-files"
import {
  compareMessages,
  withAuthor,
  type ChannelContent,
  type ZernoChannel,
  type ZernoMessage,
  type ZernoMessageList,
  type ZernoUnsentFile,
} from "@/service"

/** Message lists by the author keyhive knows, left out until it does */
function useMessageLists(urls: AutomergeUrl[]): DocMap<ZernoMessageList> {
  const { service } = useAppContext()
  const owners = useDeviceOwners()
  const version = useKeyhiveVersion()
  const [found, setFound] = useState(0)
  const [lists] = useDocuments<ZernoMessageList>(urls, { suspense: false })

  const byAuthor = useMemo(() => {
    const byAuthor: DocMap<ZernoMessageList> = new Map()
    for (const [url, list] of lists) {
      const author = service.messages.author(url)
      if (author) byAuthor.set(url, withAuthor(list, author))
    }
    return byAuthor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, lists, found])

  useEffect(() => {
    const known = new Set(owners.values())
    const check = async (url: AutomergeUrl, claimed: string) => {
      const accounts = [claimed, ...known]
      const author = await service.messages.findAuthor({ url, accounts })
      return author !== byAuthor.get(url)?.author
    }
    const checks: Promise<boolean>[] = []
    for (const [url, { author }] of lists) checks.push(check(url, author))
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
  heads: ZernoChannel["messages"] | undefined
): DocMap<ZernoMessageList> {
  const urls = useMemo(() => Object.values(heads ?? {}), [heads])
  return useMessageLists(urls)
}

export function useMessages(messageLists: DocMap<ZernoMessageList>) {
  return useMemo(() => {
    if (!messageLists || messageLists.size === 0) return []
    const messages: ZernoMessage[] = []
    for (const doc of messageLists.values()) {
      if (!doc) continue
      messages.push(...doc.messages)
    }
    messages.sort(compareMessages)
    return messages
  }, [messageLists])
}

export function useChannelClock(url: AutomergeUrl): number {
  const lists = useLatestLists(useChannelContent(url)?.messages)

  return useMemo(() => {
    let clock = 0
    for (const list of lists.values()) {
      clock = Math.max(clock, list.clock)
    }
    return clock
  }, [lists])
}

// MARK: useUnread

/** Messages from others newer than what this workspace has read of them */
export function useUnread(url: AutomergeUrl) {
  const { workspace, account: myId } = useAppContext()
  const readUntil = useDocSelector(workspace, (d) => d.lastRead[url])

  // ponytail: decrypts every channel's lists at startup; keep a count per
  // channel in the workspace if the sidebar gets slow
  const messageLists = useLatestLists(useChannelContent(url)?.messages)
  const messages = useMessages(messageLists)

  return useMemo(() => {
    const unread = messages.filter((message) =>
      isUnread(message, myId, readUntil ?? {})
    )
    let hasMore = false
    for (const list of messageLists.values()) {
      if (!list.previous || list.messages.length === 0) continue
      const isAllUnread = list.messages.every((message) =>
        isUnread(message, myId, readUntil ?? {})
      )
      if (isAllUnread) hasMore = true
    }
    return {
      count: unread.length,
      hasMore,
      isMentioned: unread.some((message) => mentionsIn(message).includes(myId)),
    }
  }, [messages, messageLists, myId, readUntil])
}

// MARK: useRecentChannels

export interface RecentChannel {
  url: AutomergeUrl
  channel: ZernoChannel
  /** The newest one, missing until someone writes */
  message?: ZernoMessage
  /** Not all that others wrote there is here yet */
  isLoading: boolean
}

/** Your channels that are known, those with the newest messages first */
export function useRecentChannels(): RecentChannel[] {
  const urls = useChannelUrls()
  const [channels] = useDocuments<ZernoChannel>(urls, { suspense: false })
  const contents = useChannelContents(urls)
  const listUrls = useMemo(() => {
    const listUrls: AutomergeUrl[] = []
    for (const { messages } of contents.values()) {
      listUrls.push(...Object.values(messages))
    }
    return listUrls
  }, [contents])
  const lists = useMessageLists(listUrls)

  return useMemo(() => {
    const recent: RecentChannel[] = []
    for (const [url, { messages, missing }] of contents) {
      const channel = channels.get(url)
      if (!channel) continue
      const listUrls = Object.values(messages)
      let newest: ZernoMessage | undefined
      for (const listUrl of listUrls) {
        const message = lists.get(listUrl)?.messages.at(-1)
        if (!message) continue
        if (!newest || compareMessages(message, newest) > 0) newest = message
      }
      const isPending = missing > 0 || listUrls.some((url) => !lists.has(url))
      recent.push({
        url,
        channel,
        message: newest,
        isLoading: !newest && isPending,
      })
    }
    return recent.sort(
      (a, b) => (b.message?.createdAt ?? 0) - (a.message?.createdAt ?? 0)
    )
  }, [channels, contents, lists])
}

// MARK: useMessagePages

const NO_MESSAGES: ZernoChannel["messages"] = {}

export function useMessagePages(content: ChannelContent | undefined) {
  const heads = content?.messages ?? NO_MESSAGES
  const [older, setOlder] = useState<Record<string, AutomergeUrl[]>>({})

  const urls = useMemo(() => {
    const urls = Object.values(heads)
    for (const pages of Object.values(older)) urls.push(...pages)
    return urls
  }, [heads, older])
  const pages = useMessageLists(urls)

  const view = useMemo(() => {
    const messages: ZernoMessage[] = []
    const pageOf = new Map<string, AutomergeUrl>()
    let encryptedCount = 0
    let frontier = -Infinity
    let next: { author: string; url: AutomergeUrl } | undefined

    for (const [author, head] of Object.entries(heads)) {
      let oldest: ZernoMessageList | undefined
      let isLoading = false
      let oldestClock = Infinity
      for (const url of [head, ...(older[author] ?? [])]) {
        const page = pages.get(url)
        if (!page) {
          isLoading = true
          break
        }
        oldest = page
        for (const message of page.messages) {
          messages.push(message)
          pageOf.set(message.id, url)
          oldestClock = Math.min(oldestClock, message.clock)
        }
      }

      if (!oldest) {
        encryptedCount++
        continue
      }
      if (!oldest.previous && !isLoading) continue
      if (oldestClock <= frontier) continue

      frontier = oldestClock
      next = undefined
      if (!isLoading) next = { author, url: oldest.previous! }
    }

    messages.sort(compareMessages)
    const visible = messages.filter((message) => message.clock >= frontier)
    return {
      messages: visible,
      pageOf,
      encryptedCount,
      hasOlder: frontier > -Infinity,
      isEmptyFrontier: frontier === Infinity,
      next,
    }
  }, [heads, older, pages])

  const { next } = view
  const loadOlder = useCallback(() => {
    if (!next) return
    setOlder((older) => {
      const loaded = older[next.author] ?? []
      if (loaded.includes(next.url)) return older
      return { ...older, [next.author]: [...loaded, next.url] }
    })
  }, [next])

  useEffect(() => {
    if (view.isEmptyFrontier) loadOlder()
  }, [view.isEmptyFrontier, loadOlder])

  return {
    messages: view.messages,
    pages,
    pageOf: view.pageOf,
    encryptedCount: view.encryptedCount + (content?.missing ?? 0),
    hasOlder: view.hasOlder,
    loadOlder,
  }
}

// MARK: useSendCopies

/** Sends copies: power is over a whole list, not over one message in it */
function useSendCopies() {
  const { service, account: author } = useAppContext()
  const profiles = useProfiles()

  return useCallback(
    async (args: {
      channel: DocHandle<ZernoChannel>
      from: AutomergeUrl /* ZernoChannel */
      messages: ZernoMessage[]
    }) => {
      const { channel, from, messages } = args
      for (const message of messages) {
        const files: ZernoUnsentFile[] = []
        for (const file of message.files ?? []) {
          files.push(await service.files.copy(file))
        }
        // Not the name you gave them, only you see that one
        const name = profiles.get(message.author)?.name
        await service.messages.send({
          channel,
          author,
          content: message.content.val,
          files: await saveFiles(service, channel, author, files),
          poll: message.poll,
          forwarded: {
            author: message.author,
            ...(name && { name }),
            createdAt: message.createdAt,
            channel: from,
            message: message.id,
            ...message.forwarded,
          },
        })
      }
    },
    [service, author, profiles]
  )
}

// MARK: useForwardMessages

interface ForwardArgs {
  messages: ZernoMessage[]
  from: AutomergeUrl /* ZernoChannel */
  to: AutomergeUrl[] /* ZernoChannel */
  comment: string
}

export function useForwardMessages() {
  const { service, account: author } = useAppContext()
  const sendCopies = useSendCopies()

  return useCallback(
    async ({ messages, from, to, comment }: ForwardArgs) => {
      const toastId = toast.loading("Forwarding")
      try {
        for (const url of to) {
          const channel = await service.channels.find(url)
          if (comment) {
            await service.messages.send({ channel, author, content: comment })
          }
          await sendCopies({ channel, from, messages })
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

// MARK: useSaved

interface SavedMessage {
  id: string
  list: AutomergeUrl /* ZernoMessageList */
}

/** The id of the first message, however many times it was forwarded */
export function originalId({ id, forwarded }: ZernoMessage): string {
  return forwarded?.message ?? id
}

/** What you saved, by {@link originalId} */
export function useSavedMessages(): Map<string, SavedMessage> {
  const content = useChannelContent(useSavedUrl())
  const { messages, pageOf, hasOlder, loadOlder } = useMessagePages(content)

  useEffect(() => {
    if (hasOlder) loadOlder()
  }, [hasOlder, loadOlder])

  return useMemo(() => {
    const saved = new Map<string, SavedMessage>()
    for (const message of messages) {
      if (!message.forwarded) continue
      const list = pageOf.get(message.id)!
      saved.set(originalId(message), { id: message.id, list })
    }
    return saved
  }, [messages, pageOf])
}

export function useSaveMessages(from: AutomergeUrl /* ZernoChannel */) {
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
        await sendCopies({ channel, from, messages })
        const label =
          messages.length === 1 ? "Saved" : `${messages.length} messages saved`
        toast.success(label, {
          action: {
            label: "Open",
            onClick: () => openPath(`/channels/${channel.url}`),
          },
        })
      } catch (e) {
        const description = (e as Error).message
        toast.error("Could not save", { description })
      }
    },
    [service, workspace, sendCopies, from, openPath, saved]
  )
}
