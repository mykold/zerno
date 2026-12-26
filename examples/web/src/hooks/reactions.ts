import { useCallback, useMemo } from "react"
import { useDocSelector, type AutomergeUrl, type DocMap } from "zerno-react"

import { useAppContext } from "@/app-context"
import type { ZernoMessageList } from "@/service"

export interface Reaction {
  emoji: string
  authors: string[] /* Account id */
}

/** The loaded pages whose reactions and votes count */
export function pagesWithReactions(
  messageLists: DocMap<ZernoMessageList>,
  newestUrls: Record<
    string /* Device id */,
    AutomergeUrl /* ZernoMessageList */
  >
): ZernoMessageList[] {
  const lists: ZernoMessageList[] = []
  for (const newestUrl of Object.values(newestUrls)) {
    let list = messageLists.get(newestUrl)
    while (list) {
      lists.push(list)
      if (!list.keepsReactions) break // TODO(old-pages)
      if (!list.previous) break
      list = messageLists.get(list.previous)
    }
  }
  return lists
}

function addReaction(reactions: Reaction[], emoji: string, author: string) {
  const reaction = reactions.find((r) => r.emoji === emoji)
  if (!reaction) reactions.push({ emoji, authors: [author] })
  else if (!reaction.authors.includes(author)) reaction.authors.push(author)
}

/** Reactions from every loaded page, by message id */
export function useReactions(
  messageLists: DocMap<ZernoMessageList>,
  newestUrls: Record<
    string /* Device id */,
    AutomergeUrl /* ZernoMessageList */
  >
): Map<string, Reaction[]> {
  return useMemo(() => {
    const reactions = new Map<string, Reaction[]>()

    for (const list of pagesWithReactions(messageLists, newestUrls)) {
      for (const [id, emojis] of Object.entries(list.reactions)) {
        const forMessage = reactions.get(id) ?? []
        reactions.set(id, forMessage)
        for (const emoji of emojis) addReaction(forMessage, emoji, list.author)
      }
    }

    return reactions
  }, [messageLists, newestUrls])
}

/** Recently picked emoji, newest first, the same on all your devices */
export function useRecentEmoji(): [string[], (emoji: string) => void] {
  const { service, workspace } = useAppContext()
  const recent = useDocSelector(workspace, (d) => d.recentEmoji)
  const remember = useCallback(
    (emoji: string) => service.workspaces.rememberEmoji({ workspace, emoji }),
    [service, workspace]
  )
  return [recent, remember]
}

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"]

/** Recent emoji first, topped up with common ones */
export function useQuickReactions(): [string[], (emoji: string) => void] {
  const [recent, remember] = useRecentEmoji()
  const quick = [...new Set([...recent, ...QUICK_REACTIONS])]
  return [quick.slice(0, QUICK_REACTIONS.length), remember]
}
