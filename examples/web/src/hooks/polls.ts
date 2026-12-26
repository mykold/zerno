import { useMemo } from "react"
import type { AutomergeUrl, DocMap } from "zerno-react"

import { pagesWithReactions } from "@/hooks/reactions"
import { lastVote, type ZernoMessageList, type ZernoVote } from "@/service"

export type Votes = Map<string /* Account id */, ZernoVote>

/** Votes from every loaded page, by message id */
export function useVotes(
  messageLists: DocMap<ZernoMessageList>,
  newestUrls: Record<
    string /* Device id */,
    AutomergeUrl /* ZernoMessageList */
  >
): Map<string, Votes> {
  return useMemo(() => {
    const votes = new Map<string, Votes>()
    for (const list of pagesWithReactions(messageLists, newestUrls)) {
      for (const [id, vote] of Object.entries(list.votes ?? {})) {
        const forMessage: Votes = votes.get(id) ?? new Map()
        votes.set(id, forMessage)
        forMessage.set(
          list.author,
          lastVote(forMessage.get(list.author), vote)!
        )
      }
    }
    return votes
  }, [messageLists, newestUrls])
}
