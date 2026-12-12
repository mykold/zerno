import { useCallback, useEffect, useMemo, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { useDocuments } from "zerno-react"

import {
  compareMessages,
  type ZernoChannel,
  type ZernoMessage,
  type ZernoMessageList,
} from "@/service"

export function useMessagePages(channel: ZernoChannel) {
  const [older, setOlder] = useState<Record<string, AutomergeUrl[]>>({})

  const urls = useMemo(() => {
    const urls = Object.values(channel.messages)
    for (const pages of Object.values(older)) urls.push(...pages)
    return urls
  }, [channel.messages, older])
  const [pages] = useDocuments<ZernoMessageList>(urls, { suspense: false })

  const view = useMemo(() => {
    const messages: ZernoMessage[] = []
    const pageOf = new Map<string, AutomergeUrl>()
    let encryptedCount = 0
    let frontier = -Infinity
    let next: { author: string; url: AutomergeUrl } | undefined

    for (const [author, head] of Object.entries(channel.messages)) {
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
  }, [channel.messages, older, pages])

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
    encryptedCount: view.encryptedCount,
    hasOlder: view.hasOlder,
    loadOlder,
  }
}
