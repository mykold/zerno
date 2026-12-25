import { useCallback, useEffect, useRef } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import { useDocSelector, useDocument } from "zerno-react"

import { useAppContext } from "@/app-context"
import { desktop, isDesktopApp } from "@/lib/desktop"
import { previewOf } from "@/lib/mentions"
import { useNames } from "@/hooks/accounts"
import { useChannelContent } from "@/hooks/channels"
import { useLatestLists, useMessages } from "@/hooks/messages"
import {
  messageText,
  type ZernoChannel,
  type ZernoMessage,
  type ZernoShared,
} from "@/service"
import { settings } from "@/settings"

/** iOS Safari has no Notification outside an installed app */
export const canNotify = isDesktopApp || "Notification" in window

/** The desktop app needs no permission */
export function notifyPermission(): NotificationPermission {
  if (isDesktopApp) return "granted"
  return canNotify ? Notification.permission : "denied"
}

export async function askToNotify(): Promise<NotificationPermission> {
  if (isDesktopApp || !canNotify) return notifyPermission()
  return await Notification.requestPermission()
}

function isAway() {
  return document.hidden || !document.hasFocus()
}

/** `silent`, because the app plays its own sound */
async function notify(title: string, options: NotificationOptions = {}) {
  if (isDesktopApp) {
    const { body = "", data } = options
    await desktop.notify({ title, body, path: data?.path })
    return
  }
  options = { silent: true, ...options }
  // Chrome on Android shows them only through the service worker, which also
  // handles the click. A development build has none
  const registration = await navigator.serviceWorker?.getRegistration()
  if (registration?.active) await registration.showNotification(title, options)
  else new Notification(title, options)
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
  const messages = useMessages(useLatestLists(useChannelContent(url)?.messages))

  const onNewMessage = useCallback(
    (message: ZernoMessage) => {
      if (!isAway()) return
      if (settings.sound) play()
      if (isDesktopApp) desktop.markUnread().catch(console.error)
      if (!settings.notifications || notifyPermission() !== "granted") return
      notify(`#${channel?.name}`, {
        body: `${nameOf(message.author)}: ${previewOf(messageText(message), nameOf)}`,
        tag: url,
        data: { path: `/channels/${url}` },
      }).catch(console.error)
    },
    [channel?.name, nameOf, url, play]
  )
  useNewMessage(messages, myId, onNewMessage)
}

// MARK: New members

function joinedThrough(shared: ZernoShared, creator: string): Set<string> {
  const ids = new Set<string>()
  for (const [id, invite] of Object.entries(shared.invites)) {
    if (invite.creator === creator && invite.joined) ids.add(id)
  }
  return ids
}

/**
 * Tells every device of this account who joined through its invites, from
 * the channel documents, so it does not matter which device settled them
 */
export function useJoinNotifications() {
  const { workspace, account, service } = useAppContext()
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
      service.channels
        .find(url as AutomergeUrl)
        .then(async (channel) => {
          if (!service.channels.isCurrent(channel.fullDoc())) return
          const shared = await service.contents.shared(channel)
          if (!isMounted) return
          let seen = joinedThrough(shared.fullDoc(), account)
          const onChange = () => {
            const doc = shared.fullDoc()
            const joined = joinedThrough(doc, account)
            for (const id of joined) {
              if (seen.has(id)) continue
              const member = doc.invites[id]!.joined!
              const { name } = channel.fullDoc()
              notifyJoined(`${nameOfRef.current(member)} joined #${name}`)
            }
            seen = joined
          }
          shared.on("change", onChange)
          stops.push(() => shared.off("change", onChange))
        })
        .catch((e) => console.error("Could not watch invites", e))
    }

    return () => {
      isMounted = false
      for (const stop of stops) stop()
    }
  }, [service, account, urls])
}

function notifyJoined(text: string) {
  if (document.hidden && notifyPermission() === "granted") {
    notify(text, { silent: !settings.sound }).catch(console.error)
    return
  }
  toast.success(text)
}
