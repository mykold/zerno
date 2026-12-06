import { useMemo, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { useDocSelector, useDocuments } from "zerno-react"

import { useAppContext } from "@/app-context"
import { mentions } from "@/components/mention"
import { useMessages } from "@/hooks/use-messages"
import { isUnread } from "@/components/chat/timeline"
import type { ZernoChannel, ZernoMessageList } from "@/service"

/** Messages from others newer than what this workspace has read of them */
export function useUnread(url: AutomergeUrl, channel: ZernoChannel) {
  const { workspace, service } = useAppContext()
  const [myId] = useState(() => service.zerno.identity.id("string"))
  const readUntil = useDocSelector(workspace, (d) => d.lastRead[url])

  // ponytail: decrypts every channel's lists at startup; keep a count per
  // channel in the workspace if the sidebar gets slow
  const urls = useMemo(() => Object.values(channel.messages), [channel.messages])
  const [messageLists] = useDocuments<ZernoMessageList>(urls, {
    suspense: false,
  })
  const messages = useMessages(messageLists)

  return useMemo(() => {
    const unread = messages.filter(
      (message) => isUnread(message, myId, readUntil ?? {})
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
      isMentioned: unread.some((message) =>
        mentions(message.content.val).includes(myId)
      ),
    }
  }, [messages, messageLists, myId, readUntil])
}
