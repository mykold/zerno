import { useEffect, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import { useDocHandles } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useDeviceOwners, useNames } from "@/hooks/accounts"
import { labelMentions } from "@/lib/mentions"
import {
  isPhoto,
  isSticker,
  searchedText,
  type FoundMessage,
  type ZernoChannel,
  type ZernoMessage,
} from "@/service"

const RESULTS_AT_ONCE = 50
// Longer than this and the letter that was typed shows late
const BUSY_MS = 12

export const MESSAGE_KINDS = ["Links", "Photos", "Files"] as const
export type MessageKind = (typeof MESSAGE_KINDS)[number]

function hasKind(
  { content, files = [] }: ZernoMessage,
  kind: MessageKind
): boolean {
  if (kind === "Links") return /https?:\/\//.test(content.val)
  if (kind === "Photos")
    return files.some((file) => isPhoto(file) && !isSticker(file))
  return files.some((file) => !isPhoto(file))
}

/** 0 is the best match, `undefined` is none. Both are in lower case */
export function rankOf(text: string, query: string): number | undefined {
  const at = text.indexOf(query)
  if (at < 0) return undefined
  if (at === 0) return 0
  return /[\s\-_#]/.test(text[at - 1]) ? 1 : 2
}

// MARK: useMessageSearch

interface Search {
  /** What it is for, results of another one are not shown */
  key: string
  results: FoundMessage[]
  limit: number
  isDone: boolean
}

/**
 * Messages with `query` in all that is on this device, the newest first. The
 * older ones come while it is on screen, up to a limit that `showMore` raises
 */
export function useMessageSearch(args: {
  channelUrls: AutomergeUrl[]
  /** In lower case */
  query: string
  kind?: MessageKind
}) {
  const { query, kind } = args
  const { service } = useAppContext()
  const nameOf = useNames()
  const owners = useDeviceOwners()
  const handles = useDocHandles<ZernoChannel>(args.channelUrls, {
    suspense: false,
  })
  const key = JSON.stringify([query, kind])
  const [search, setSearch] = useState<Search>()
  const isCurrent = search?.key === key
  const limit = isCurrent ? search.limit : RESULTS_AT_ONCE

  useEffect(() => {
    if (!query && !kind) return
    const stop = new AbortController()
    const matches = (message: ZernoMessage) => {
      if (kind && !hasKind(message, kind)) return false
      const text = labelMentions(searchedText(message), nameOf)
      return text.toLowerCase().includes(query)
    }

    const run = async () => {
      const channels = [...handles.values()].filter((h) => h !== undefined)
      const found: FoundMessage[] = []
      const show = (isDone: boolean) => {
        found.sort((a, b) => b.message.createdAt - a.message.createdAt)
        setSearch({ key, results: found.slice(0, limit), limit, isDone })
      }

      let isStopped = false
      let busySince = performance.now()
      for await (const page of service.messages.search({
        channels,
        accounts: [...new Set(owners.values())],
        matches,
        signal: stop.signal,
      })) {
        found.push(...page.found)
        isStopped = found.length > limit && !page.hasNewer
        if (isStopped) break
        if (performance.now() - busySince < BUSY_MS) continue
        show(false)
        await new Promise((resolve) => setTimeout(resolve))
        if (stop.signal.aborted) return
        busySince = performance.now()
      }
      if (!stop.signal.aborted) show(!isStopped && found.length <= limit)
    }
    run().catch((e: Error) => {
      if (stop.signal.aborted) return
      toast.error("Could not search", { id: "search", description: e.message })
    })
    return () => stop.abort()
  }, [service, handles, owners, nameOf, key, query, kind, limit])

  return {
    results: isCurrent ? search.results : [],
    isDone: isCurrent && search.isDone,
    /** There is more than it shows */
    isFull: isCurrent && !search.isDone && search.results.length >= limit,
    showMore: () =>
      setSearch((search) => search && { ...search, limit: limit * 2 }),
  }
}
