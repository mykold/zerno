import { useCallback, useEffect, useRef, useSyncExternalStore } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import { useDocSelector, useDocument } from "zerno-react"

import { useAppContext } from "@/app-context"
import { desktop, isDesktopApp } from "@/lib/desktop"
import { channelPath } from "@/lib/channel-link"
import { previewOf } from "@/lib/mentions"
import { useNames } from "@/hooks/accounts"
import { openSettings } from "@/hooks/navigation"
import { useLatestLists, useMessages } from "@/hooks/messages"
import {
  messageText,
  type ZernoChannel,
  type ZernoMessage,
  type ZernoShared,
} from "@/service"
import { changeSettings, onSettingsChange, settings } from "@/settings"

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

// MARK: Mute

export function useIsMuted(): boolean {
  return useSyncExternalStore(onSettingsChange, () => settings.isMuted)
}

/** The menu of the desktop app in the tray, its check mark follows ours */
export function useTrayMenu() {
  const isMuted = useIsMuted()

  useEffect(() => {
    if (isDesktopApp) desktop.showMuted(isMuted).catch(console.error)
  }, [isMuted])

  useEffect(() => {
    const stops = [
      desktop.on("muted", (isMuted) => changeSettings({ isMuted })),
      desktop.on("settings", () => openSettings("general")),
    ]
    return () => {
      for (const stop of stops) stop()
    }
  }, [])
}

// MARK: New messages

function useNewMessage(
  messages: ZernoMessage[],
  account: string,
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
    if (latest.author === account) return

    onNewMessage(latest)
  }, [messages, account, onNewMessage])
}

export function useNewMessageTitle(messages: ZernoMessage[], account: string) {
  const unreadsRef = useRef(0)
  const baseTitleRef = useRef(document.title)

  useNewMessage(messages, account, () => {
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
export function useMessageNotifications(
  channelUrl: AutomergeUrl,
  play: () => void
) {
  const { account } = useAppContext()
  const nameOf = useNames()
  const [channel] = useDocument<ZernoChannel>(channelUrl, { suspense: false })
  const messages = useMessages(useLatestLists(channelUrl))

  const onNewMessage = useCallback(
    (message: ZernoMessage) => {
      if (!isAway()) return
      if (isDesktopApp) desktop.markUnread().catch(console.error)
      if (settings.isMuted) return
      if (settings.sound) play()
      if (!settings.notifications || notifyPermission() !== "granted") return
      notify(`#${channel?.name}`, {
        body: `${nameOf(message.author)}: ${previewOf(messageText(message), nameOf)}`,
        tag: channelUrl,
        data: { path: channelPath({ channelUrl }) },
      }).catch(console.error)
    },
    [channel?.name, nameOf, channelUrl, play]
  )
  useNewMessage(messages, account, onNewMessage)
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
  const channelUrls = useDocSelector(workspace, (d) => d.channelUrls.join(" "))
  const nameOf = useNames()
  const nameOfRef = useRef(nameOf)
  useEffect(() => {
    nameOfRef.current = nameOf
  }, [nameOf])

  useEffect(() => {
    let isMounted = true
    const stops: (() => void)[] = []

    for (const channelUrl of channelUrls.split(" ").filter(Boolean)) {
      service.channels
        .find(channelUrl as AutomergeUrl)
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
              const member = doc.invites[id].joined!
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
  }, [service, account, channelUrls])
}

function notifyJoined(text: string) {
  if (settings.isMuted) return
  if (document.hidden && notifyPermission() === "granted") {
    notify(text, { silent: !settings.sound }).catch(console.error)
    return
  }
  toast.success(text)
}
