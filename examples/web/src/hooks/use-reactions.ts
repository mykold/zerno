import { useMemo } from "react"
import type { AutomergeUrl, DocMap } from "@automerge/react"

import type { ZernoMessageList } from "@/service"

export interface Reaction {
  emoji: string
  authors: string[] /* Identifier */
}

/** Reactions from every message list, by message id */
export function useReactions(
  messageLists: DocMap<ZernoMessageList>,
  authors: Record<string /* Identifier */, AutomergeUrl /* ZernoMessageList */>
): Map<string, Reaction[]> {
  return useMemo(() => {
    const reactions = new Map<string, Reaction[]>()

    for (const [author, url] of Object.entries(authors)) {
      const list = messageLists.get(url)
      if (!list?.reactions) continue

      for (const [id, emojis] of Object.entries(list.reactions)) {
        const forMessage = reactions.get(id) ?? []
        reactions.set(id, forMessage)
        for (const emoji of emojis) {
          const reaction = forMessage.find((r) => r.emoji === emoji)
          if (reaction) reaction.authors.push(author)
          else forMessage.push({ emoji, authors: [author] })
        }
      }
    }

    return reactions
  }, [messageLists, authors])
}
