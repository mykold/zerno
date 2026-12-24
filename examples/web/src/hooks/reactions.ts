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
  heads: Record<
    string /* Device Identifier */,
    AutomergeUrl /* ZernoMessageList */
  >
): ZernoMessageList[] {
  const lists: ZernoMessageList[] = []
  for (const head of Object.values(heads)) {
    let list = messageLists.get(head)
    while (list) {
      lists.push(list)
      if (!list.keepsReactions) break // TODO(old-pages)
      if (!list.previous) break
      list = messageLists.get(list.previous)
    }
  }
  return lists
}

/** Reactions from every loaded page, by message id */
export function useReactions(
  messageLists: DocMap<ZernoMessageList>,
  heads: Record<
    string /* Device Identifier */,
    AutomergeUrl /* ZernoMessageList */
  >
): Map<string, Reaction[]> {
  return useMemo(() => {
    const reactions = new Map<string, Reaction[]>()

    for (const list of pagesWithReactions(messageLists, heads)) {
      for (const [id, emojis] of Object.entries(list.reactions)) {
        const forMessage = reactions.get(id) ?? []
        reactions.set(id, forMessage)
        for (const emoji of emojis) {
          const reaction = forMessage.find((r) => r.emoji === emoji)
          if (!reaction) forMessage.push({ emoji, authors: [list.author] })
          else if (!reaction.authors.includes(list.author)) {
            reaction.authors.push(list.author)
          }
        }
      }
    }

    return reactions
  }, [messageLists, heads])
}

const NONE: string[] = []

/** Recently picked emoji, newest first, the same on all your devices */
export function useRecentEmoji(): [string[], (emoji: string) => void] {
  const { service, workspace } = useAppContext()
  const recent = useDocSelector(workspace, (d) => d.recentEmoji) ?? NONE
  const remember = useCallback(
    (emoji: string) => service.workspaces.rememberEmoji({ workspace, emoji }),
    [service, workspace]
  )
  return [recent, remember]
}
