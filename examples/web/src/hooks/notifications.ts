import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import {
  useDocHandles,
  useDocSelector,
  useDocument,
  useGroupMembers,
  useKeyhiveVersion,
} from "zerno-react"

import { useAppContext } from "@/app-context"
import { desktop, isDesktopApp } from "@/lib/desktop"
import { channelPath } from "@/lib/channel-link"
import { mentionsIn, previewOf } from "@/lib/mentions"
import { useNames } from "@/hooks/accounts"
import { openSettings } from "@/hooks/navigation"
import { useLatestLists, useMessages } from "@/hooks/messages"
import {
  messageText,
  type ToldChannel,
  type ZernoChannel,
  type ZernoMessage,
  type ZernoShared,
} from "@/service"
import {
  changeSettings,
  onSettingsChange,
  settings,
  type NotifyAbout,
} from "@/settings"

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

// MARK: What a channel tells about

export function notifyAbout(channelUrl: AutomergeUrl): NotifyAbout {
  return settings.channelNotifyAbout[channelUrl] ?? settings.notifyAbout
}

export function useNotifyAbout(channelUrl: AutomergeUrl): NotifyAbout {
  return useSyncExternalStore(onSettingsChange, () => notifyAbout(channelUrl))
}

/** `undefined`, or the same as in the settings, makes the channel follow them */
export function setNotifyAbout(
  channelUrl: AutomergeUrl,
  about: NotifyAbout | undefined
) {
  const channelNotifyAbout = { ...settings.channelNotifyAbout }
  if (about && about !== settings.notifyAbout) {
    channelNotifyAbout[channelUrl] = about
  } else {
    delete channelNotifyAbout[channelUrl]
  }
  changeSettings({ channelNotifyAbout })
}

// MARK: New messages

function useNewMessages(
  messages: ZernoMessage[],
  account: string,
  onNewMessages: (messages: ZernoMessage[]) => void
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
    const fresh = messages.filter(
      ({ author, clock }) => clock > previous.clock && author !== account
    )
    if (fresh.length > 0) onNewMessages(fresh)
  }, [messages, account, onNewMessages])
}

export function useNewMessageTitle(messages: ZernoMessage[], account: string) {
  const unreadsRef = useRef(0)
  const baseTitleRef = useRef(document.title)

  useNewMessages(messages, account, (fresh) => {
    if (!isAway()) return

    unreadsRef.current += fresh.length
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

/** Tells about messages from others while the app is not in focus */
export function useMessageNotifications(
  channelUrl: AutomergeUrl,
  play: () => void
) {
  const { service, account } = useAppContext()
  const nameOf = useNames()
  const [channel] = useDocument<ZernoChannel>(channelUrl, { suspense: false })
  const isForTwo = useGroupMembers(channel?.group).length === 2
  const messages = useMessages(useLatestLists(channelUrl))

  const isForYou = (message: ZernoMessage) => {
    if (isForTwo || mentionsIn(message).includes(account)) return true
    const { replyTo } = message
    if (!replyTo) return false
    return messages.find(({ id }) => id === replyTo)?.author === account
  }

  const onNewMessages = (fresh: ZernoMessage[]) => {
    const about = notifyAbout(channelUrl)
    if (!isAway() || about === "nothing") return
    if (isDesktopApp) desktop.markUnread().catch(console.error)
    if (settings.isMuted) return
    // Then sw.js shows it, or two of them would come
    if (document.hidden && service.pushAddress.isTold(channelUrl)) return

    if (about === "forYou") fresh = fresh.filter(isForYou)
    if (fresh.length === 0) return
    if (settings.sound) play()
    if (!settings.notifications || notifyPermission() !== "granted") return

    const [message] = fresh
    let text = "New message"
    if (settings.showsText) {
      text = previewOf(messageText(message), nameOf, (link) =>
        service.notes.kindOf(link)
      )
    }
    let body = `${nameOf(message.author)}: ${text}`
    if (fresh.length > 1) body = `${fresh.length} new messages`
    notify(`#${channel?.name}`, {
      body,
      tag: channelUrl,
      data: { path: channelPath({ channelUrl }) },
    }).catch(console.error)
  }
  useNewMessages(messages, account, onNewMessages)
}

// MARK: While the app is closed

const canPush =
  !isDesktopApp &&
  canNotify &&
  "serviceWorker" in navigator &&
  "PushManager" in window

/** Whether something around passes notifications on to a closed app */
export function useCanPush(): boolean {
  const { push } = useAppContext().service
  const [hasProxy, setHasProxy] = useState(false)
  useEffect(() => {
    if (!canPush) return
    const find = () =>
      push
        .findProxy()
        .then((proxy) => setHasProxy(proxy !== undefined))
        .catch(console.error)
    find()
    window.addEventListener("online", find)
    return () => window.removeEventListener("online", find)
  }, [push])
  return hasProxy
}

/** `sw.js` reads them from there */
async function shareSettings() {
  const { showsText, sound } = settings
  const cache = await caches.open("zerno-settings")
  await cache.put("/push", Response.json({ showsText, sound }))
}

/** Gives your channels the address of this device while you want to be told */
export function usePush() {
  const { service, workspace, account } = useAppContext()
  const { notifications, isMuted, notifyAbout, channelNotifyAbout } =
    useSyncExternalStore(onSettingsChange, () => settings)
  const isOn = useCanPush() && notifications && !isMuted
  const version = useKeyhiveVersion()
  const channelUrls = useDocSelector(workspace, (d) => d.channelUrls)
  const handles = useDocHandles<ZernoChannel>(channelUrls, { suspense: false })
  const about = useMemo(
    () => ({ all: notifyAbout, one: channelNotifyAbout }),
    [notifyAbout, channelNotifyAbout]
  )
  // One run at a time, or two of them make two addresses
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    if (!canPush) return
    shareSettings().catch(console.error)
    return onSettingsChange(() => shareSettings().catch(console.error))
  }, [])

  useEffect(() => {
    if (!canPush) return
    const settle = async () => {
      if (Notification.permission !== "granted") return
      if (!isOn) {
        // Only what was turned off, not a proxy that is away for a moment
        if (!settings.notifications || settings.isMuted) {
          await service.pushAddress.stop(account)
        }
        return
      }
      const channels: ToldChannel[] = []
      const pendingUrls: AutomergeUrl[] = []
      for (const channelUrl of channelUrls) {
        const channel = handles.get(channelUrl)
        const wanted = about.one[channelUrl] ?? about.all
        if (!channel) pendingUrls.push(channelUrl)
        else if (
          wanted !== "nothing" &&
          service.channels.isCurrent(channel.fullDoc()) &&
          (await service.channels.canWrite(channel.fullDoc(), account))
        ) {
          channels.push({ channel, about: wanted })
        }
      }
      // A development build has none until it is needed
      await navigator.serviceWorker.register("/sw.js")
      const registration = await navigator.serviceWorker.ready
      await service.pushAddress.settle({
        registration,
        account,
        channels,
        pendingUrls,
      })
    }
    queue.current = queue.current
      .then(settle)
      .catch((e) => console.error("Could not share where to notify you", e))
  }, [service, account, isOn, about, channelUrls, handles, version])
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
