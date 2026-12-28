import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react"
import { useDocSelector, usePresence, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import type { Member } from "@/components/member-row"
import {
  useChannelAccounts,
  useDeviceOwners,
  useNames,
  useProfile,
  useProfiles,
} from "@/hooks/accounts"
import { useActive, useVisible } from "@/hooks/browser"
import { useRelayConnected, useRelayOffline } from "@/hooks/relay"
import type { ZernoChannel } from "@/service"

const ONLINE_REPEAT_MS = 15_000
const TYPING_REPEAT_MS = 3000
// A computer left open would keep the phone silent
const IDLE_MS = 5 * 60_000

function readTrue(value: unknown): true | undefined {
  return value === true ? true : undefined
}

const NOBODY = new Set<string>()
const OnlineDevicesContext = createContext(NOBODY)
const OnlineContext = createContext(NOBODY)

/**
 * Says that you are online while you use Zerno, unless you turned it off,
 * and listens to everyone in your channels
 */
export function OnlineProvider({ children }: { children: React.ReactNode }) {
  const { workspace, account, service } = useAppContext()
  const isShown = useDocSelector(workspace, (d) => d.privacy.online)
  const isConnected = useRelayConnected()
  const isVisible = useVisible()
  const isActive = useActive(IDLE_MS)
  const owners = useDeviceOwners()
  const profiles = useProfiles()
  useMarkSeen()
  useMarkZone()

  const others = useMemo(() => {
    const others: string[] = []
    for (const { online } of profiles.values()) if (online) others.push(online)
    return others
  }, [profiles])
  const [heard, share] = usePresence({
    address: profiles.get(account)?.online,
    others,
    repeatMs: ONLINE_REPEAT_MS,
    read: readTrue,
  })
  const isTold = isShown && isVisible && isActive && isConnected
  useEffect(() => share(isTold || undefined), [share, isTold])

  const devices = useMemo(() => new Set(heard.keys()), [heard])
  useEffect(() => {
    service.push.setOnline(isConnected ? devices : NOBODY)
  }, [service, devices, isConnected])
  const accounts = useMemo(() => {
    const accounts = new Set<string>()
    if (isShown) accounts.add(account)
    for (const device of devices) {
      const owner = owners.get(device)
      if (owner) accounts.add(owner)
    }
    return accounts
  }, [devices, owners, account, isShown])

  return (
    <OnlineDevicesContext.Provider value={isConnected ? devices : NOBODY}>
      <OnlineContext.Provider value={isConnected ? accounts : NOBODY}>
        {children}
      </OnlineContext.Provider>
    </OnlineDevicesContext.Provider>
  )
}

/** Keeps when you were last seen, unless you turned it off */
function useMarkSeen() {
  const { workspace, service } = useAppContext()
  const isSeen = useDocSelector(workspace, (d) => d.privacy.seen)

  useEffect(() => {
    if (!isSeen) return
    const mark = () => {
      if (document.hidden) return
      service.profiles.markSeen(workspace).catch(console.error)
    }
    mark()
    const timer = setInterval(mark, 60_000)
    document.addEventListener("visibilitychange", mark)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", mark)
    }
  }, [service, workspace, isSeen])
}

/** Keeps your time zone, if you show it. The last device that you took has it */
function useMarkZone() {
  const { workspace, service } = useAppContext()
  const isShown = useDocSelector(workspace, (d) => d.privacy.zone)

  useEffect(() => {
    if (!isShown) return
    const mark = () => {
      if (document.hidden) return
      service.profiles.markZone(workspace).catch(console.error)
    }
    mark()
    document.addEventListener("visibilitychange", mark)
    return () => document.removeEventListener("visibilitychange", mark)
  }, [service, workspace, isShown])
}

/* eslint-disable react-refresh/only-export-components */

// MARK: Online

/** The accounts that have Zerno on screen now */
export function useOnline(): Set<string /* Account id */> {
  return useContext(OnlineContext)
}

export function useOnlineDevices(): Set<string> {
  return useContext(OnlineDevicesContext)
}

// MARK: Typing

const TYPING_IDLE_MS = 3000

/**
 * Tells the channel while `draft` is being typed, unless you turned it off,
 * and returns who else is typing. Nothing is sent while the draft is idle.
 *
 * @example
 * const [draft, setDraft] = useState("")
 * const typers = useTyping(channel, draft.trim())
 */
export function useTyping(
  channel: DocHandle<ZernoChannel>,
  draft: string
): string[] {
  const { workspace } = useAppContext()
  const isShown = useDocSelector(workspace, (d) => d.privacy.typing)
  const [isTyping, setIsTyping] = useState(false)

  // The draft a channel opens with was typed earlier
  const [lastDraft, setLastDraft] = useState(draft)
  if (draft !== lastDraft) {
    setLastDraft(draft)
    setIsTyping(draft !== "")
  }

  useEffect(() => {
    if (!isTyping) return
    const idle = setTimeout(() => setIsTyping(false), TYPING_IDLE_MS)
    return () => clearTimeout(idle)
  }, [draft, isTyping])

  const isTold = isTyping && isShown
  useEffect(() => {
    if (!isTold) return
    setOwnTyping(true)
    return () => setOwnTyping(false)
  }, [isTold])

  return useTypers(channel, isTold)
}

/** Who else is typing in the channel now, `isTyping` tells that you are */
export function useTypers(
  channel: DocHandle<ZernoChannel> | undefined,
  isTyping = false
): string[] {
  const { account } = useAppContext()
  const owners = useDeviceOwners()
  const [heard, share] = usePresence({
    address: useDocSelector(channel, (d) => d.typing),
    repeatMs: TYPING_REPEAT_MS,
    read: readTrue,
  })
  useEffect(() => share(isTyping || undefined), [share, isTyping])

  const typers = new Set<string>()
  for (const device of heard.keys()) {
    const owner = owners.get(device)
    if (owner && owner !== account) typers.add(owner)
  }
  return [...typers]
}

// MARK: useOwnStatus

let isOwnTyping = false
const listeners = new Set<() => void>()

function setOwnTyping(next: boolean) {
  isOwnTyping = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export type OwnStatus =
  "connecting" | "offline" | "typing" | "online" | "seen" | "hidden"

/** What others see of you right now: the first that applies */
export function useOwnStatus(): OwnStatus {
  const { workspace, account, service } = useAppContext()
  const privacy = useDocSelector(workspace, (d) => d.privacy)
  const seen = useProfile(account)?.seen
  const isConnected = useRelayConnected()
  const hasLostRelay = useRelayOffline()
  const isTypingNow = useSyncExternalStore(subscribe, () => isOwnTyping)

  if (!isConnected) {
    const isOffline = hasLostRelay || service.relays.length === 0
    return isOffline ? "offline" : "connecting"
  }
  if (isTypingNow) return "typing"
  if (privacy.online) return "online"
  if (privacy.seen && seen) return "seen"
  return "hidden"
}

// MARK: useOnlineGroups

/** Who is here now and who is not; one group, `title`, while the relay is away */
export function useOnlineGroups<T extends { id: string }>(
  members: T[],
  title: string
) {
  const online = useOnline()
  const isConnected = useRelayConnected()
  if (!isConnected) return [{ title, members }]

  const groups = [
    { title: "Online", members: members.filter(({ id }) => online.has(id)) },
    { title: "Offline", members: members.filter(({ id }) => !online.has(id)) },
  ]
  return groups.filter(({ members }) => members.length > 0)
}

// MARK: usePeople

/**
 * Everyone else in your channels: who is online, then who was here last.
 * `undefined` until they are known
 */
export function usePeople(): { id: string }[] | undefined {
  const { account } = useAppContext()
  const accounts = useChannelAccounts()
  const online = useOnline()
  const profiles = useProfiles()
  const nameOf = useNames()

  return useMemo(() => {
    // You are in every channel of yours
    if (accounts.length === 0) return undefined
    const seenOf = (id: string) => profiles.get(id)?.seen ?? 0
    return accounts
      .filter((id) => id !== account)
      .sort(
        (a, b) =>
          Number(online.has(b)) - Number(online.has(a)) ||
          seenOf(b) - seenOf(a) ||
          nameOf(a).localeCompare(nameOf(b))
      )
      .map((id) => ({ id }))
  }, [accounts, account, online, profiles, nameOf])
}

// MARK: useSortedMembers

/** You first, then the owner, then who is online, then by power */
export function useSortedMembers(members: Member[], owner: string): Member[] {
  const { account } = useAppContext()
  const online = useOnline()
  return useMemo(
    () =>
      [...members].sort(
        (a, b) =>
          Number(b.id === account) - Number(a.id === account) ||
          Number(b.id === owner) - Number(a.id === owner) ||
          Number(online.has(b.id)) - Number(online.has(a.id)) ||
          b.power.level - a.power.level ||
          a.id.localeCompare(b.id)
      ),
    [members, owner, account, online]
  )
}
