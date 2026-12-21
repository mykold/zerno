import { useCallback, useEffect, useRef } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import { useDocSelector, useDocument, useZerno } from "zerno-react"

import { useAppContext } from "@/app-context"
import { labelMentions } from "@/components/mention"
import { useNames } from "@/hooks/accounts"
import { useLatestLists, useMessages } from "@/hooks/messages"
import { messageText, type ZernoChannel, type ZernoMessage } from "@/service"
import { settings } from "@/settings"

/** iOS Safari has no Notification outside an installed app */
export const canNotify = "Notification" in window

function isAway() {
  return document.hidden || !document.hasFocus()
}

/** `silent`, because the app plays its own sound */
async function notify(title: string, options: NotificationOptions = {}) {
  options = { silent: true, ...options }
  // Chrome on Android shows them only through the service worker, which also
  // handles the click. A development build has none
  const registration = await navigator.serviceWorker?.getRegistration()
  if (registration?.active) await registration.showNotification(title, options)
  else new Notification(title, options)
}

/** Opens what a clicked notification is about, sent by sw.js */
export function useNotificationClicks() {
  const navigate = useNavigate()

  useEffect(() => {
    const onMessage = ({ data }: MessageEvent) => {
      if (data?.type === "open") navigate(data.path)
    }
    navigator.serviceWorker?.addEventListener("message", onMessage)
    return () =>
      navigator.serviceWorker?.removeEventListener("message", onMessage)
  }, [navigate])
}

// MARK: New messages

function useNewMessage(
  messages: ZernoMessage[],
  myId: string,
  onNewMessage: (message: ZernoMessage) => void
) {
  const latestRef = useRef<{ id: string; clock: number } | null>(null)

  useEffect(() => {
    const latest = messages[messages.length - 1]
    if (!latest) return

    const previous = latestRef.current
    latestRef.current = { id: latest.id, clock: latest.clock }

    // Only react to a message newer than the previous latest, so loading
    // history or deleting the last message never triggers the handler.
    if (!previous) return
    if (latest.id === previous.id || latest.clock <= previous.clock) {
      return
    }
    if (latest.author === myId) return

    onNewMessage(latest)
  }, [messages, myId, onNewMessage])
}

export function useNewMessageTitle(messages: ZernoMessage[], myId: string) {
  const unreadsRef = useRef(0)
  const baseTitleRef = useRef(document.title)

  useNewMessage(messages, myId, () => {
    if (!isAway()) return

    unreadsRef.current += 1
    document.title = `(${unreadsRef.current}) ${baseTitleRef.current}`
  })

  useEffect(() => {
    const baseTitle = baseTitleRef.current

    const reset = () => {
      if (document.hidden) return

      unreadsRef.current = 0
      document.title = baseTitle
    }

    window.addEventListener("focus", reset)
    document.addEventListener("visibilitychange", reset)

    return () => {
      window.removeEventListener("focus", reset)
      document.removeEventListener("visibilitychange", reset)

      unreadsRef.current = 0
      document.title = baseTitle
    }
  }, [])
}

/** Tells about a message from someone else while the app is not in focus */
export function useMessageNotifications(url: AutomergeUrl, play: () => void) {
  const { account: myId } = useAppContext()
  const nameOf = useNames()
  const [channel] = useDocument<ZernoChannel>(url, { suspense: false })
  const messages = useMessages(useLatestLists(channel?.messages))

  const onNewMessage = useCallback(
    (message: ZernoMessage) => {
      if (!isAway()) return
      if (settings.sound) play()
      if (!settings.notifications || !canNotify) return
      if (Notification.permission !== "granted") return
      notify(`#${channel?.name}`, {
        body: `${nameOf(message.author)}: ${labelMentions(messageText(message), nameOf)}`,
        tag: url,
        data: { path: `/channels/${url}` },
      }).catch(console.error)
    },
    [channel?.name, nameOf, url, play]
  )
  useNewMessage(messages, myId, onNewMessage)
}

// MARK: New members

function joinedThrough(channel: ZernoChannel, creator: string): Set<string> {
  const ids = new Set<string>()
  for (const [id, invite] of Object.entries(channel.invites ?? {})) {
    if (invite.creator === creator && invite.joined) ids.add(id)
  }
  return ids
}

/**
 * Tells every device of this account who joined through its invites, from
 * the channel documents, so it does not matter which device settled them
 */
export function useJoinNotifications() {
  const zerno = useZerno()
  const { workspace, account } = useAppContext()
  // A string, so typing a draft does not watch the channels again
  const urls = useDocSelector(workspace, (d) => d.channels.join(" "))
  const nameOf = useNames()
  const nameOfRef = useRef(nameOf)
  useEffect(() => {
    nameOfRef.current = nameOf
  }, [nameOf])

  useEffect(() => {
    let isMounted = true
    const stops: (() => void)[] = []

    for (const url of urls.split(" ").filter(Boolean)) {
      zerno.documents
        .find<ZernoChannel>(url as AutomergeUrl)
        .then((channel) => {
          if (!isMounted) return
          let seen = joinedThrough(channel.fullDoc(), account)
          const onChange = () => {
            const doc = channel.fullDoc()
            const joined = joinedThrough(doc, account)
            for (const id of joined) {
              if (seen.has(id)) continue
              const member = doc.invites![id]!.joined!
              notifyJoined(`${nameOfRef.current(member)} joined #${doc.name}`)
            }
            seen = joined
          }
          channel.on("change", onChange)
          stops.push(() => channel.off("change", onChange))
        })
        .catch((e) => console.error("Could not watch invites", e))
    }

    return () => {
      isMounted = false
      for (const stop of stops) stop()
    }
  }, [zerno, workspace, account, urls])
}

function notifyJoined(text: string) {
  if (document.hidden && canNotify && Notification.permission === "granted") {
    notify(text, { silent: !settings.sound }).catch(console.error)
    return
  }
  toast.success(text)
}
