import { useCallback, useMemo } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { useDocument, useDocuments } from "zerno-react"

import { useAppContext } from "@/app-context"
import { labelMentions } from "@/components/mention"
import { useMessages } from "@/hooks/use-messages"
import { useNewMessage } from "@/hooks/use-new-message"
import { useNames } from "@/hooks/use-profiles"
import {
  messageText,
  type ZernoChannel,
  type ZernoMessage,
  type ZernoMessageList,
} from "@/service"

/** iOS Safari has no Notification outside an installed app */
export const canNotify = "Notification" in window

/** A system notification for a message from someone else while the tab is hidden */
export function useMessageNotifications(url: AutomergeUrl) {
  const { account: myId } = useAppContext()
  const nameOf = useNames()
  const [channel] = useDocument<ZernoChannel>(url, { suspense: false })
  const urls = useMemo(
    () => Object.values(channel?.messages ?? {}),
    [channel?.messages]
  )
  const [messageLists] = useDocuments<ZernoMessageList>(urls, {
    suspense: false,
  })
  const messages = useMessages(messageLists)

  const notify = useCallback(
    (message: ZernoMessage) => {
      if (!document.hidden || Notification.permission !== "granted") return
      const notification = new Notification(`#${channel?.name}`, {
        body: `${nameOf(message.author)}: ${labelMentions(messageText(message), nameOf)}`,
        tag: url,
      })
      notification.onclick = () => {
        window.focus()
        history.pushState(null, "", `/channels/${url}`)
        dispatchEvent(new PopStateEvent("popstate"))
        notification.close()
      }
    },
    [channel?.name, nameOf, url]
  )
  useNewMessage(messages, myId, notify)
}
