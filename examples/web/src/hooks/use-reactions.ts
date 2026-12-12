import { useMemo } from "react"
import type { AutomergeUrl, DocMap } from "@automerge/react"

import type { ZernoMessageList } from "@/service"

export interface Reaction {
  emoji: string
  authors: string[] /* Account id */
}

/** Reactions from every message list, by message id */
export function useReactions(
  messageLists: DocMap<ZernoMessageList>,
  heads: Record<string /* Device Identifier */, AutomergeUrl /* ZernoMessageList */>
): Map<string, Reaction[]> {
  return useMemo(() => {
    const reactions = new Map<string, Reaction[]>()

    for (const url of Object.values(heads)) {
      const list = messageLists.get(url)
      if (!list) continue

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
