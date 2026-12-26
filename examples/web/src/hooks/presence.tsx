import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import {
  isSignalAddress,
  SignalPeers,
  useDocSelector,
  useZerno,
  type DocHandle,
} from "zerno-react"

import { useAppContext } from "@/app-context"
import type { Member } from "@/components/member-row"
import { useDeviceOwners, useProfile, useProfiles } from "@/hooks/accounts"
import { useRelayConnected, useRelayOffline } from "@/hooks/relay"
import type { ZernoChannel } from "@/service"

const ONLINE_REPEAT_MS = 15_000
// Three signals missed in a row
const ONLINE_GONE_MS = 45_000
const MAX_ANSWERED = 20

const ONLINE = Uint8Array.of(1)
const OFFLINE = Uint8Array.of(0)

const NOBODY = new Set<string>()
const OnlineDevicesContext = createContext(NOBODY)
const OnlineContext = createContext(NOBODY)

/**
 * Says that you are online while Zerno is on screen, unless you turned it
 * off, and listens to everyone in your channels
 */
export function OnlineProvider({ children }: { children: React.ReactNode }) {
  const { workspace, account } = useAppContext()
  const isShown = useDocSelector(workspace, (d) => d.privacy.online)
  const isConnected = useRelayConnected()
  const owners = useDeviceOwners()
  // Someone who has just come online does not know yet who already is
  const { devices, arrive, leave } = useDevices(useBroadcast())
  const profiles = useProfiles()

  const listeners: React.ReactNode[] = []
  for (const [id, { online }] of profiles) {
    if (!online) continue
    listeners.push(
      <Listener
        key={online}
        account={id}
        address={online}
        onArrive={arrive}
        onLeave={leave}
      />
    )
  }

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
        {listeners}
        {children}
      </OnlineContext.Provider>
    </OnlineDevicesContext.Provider>
  )
}

// MARK: useBroadcast

/** Returns what answers a device that has just come online */
function useBroadcast(): React.RefObject<() => void> {
  const zerno = useZerno()
  const { workspace, account, service } = useAppContext()
  const address = useProfiles().get(account)?.online
  const isShown = useDocSelector(workspace, (d) => d.privacy.online)
  const isSeen = useDocSelector(workspace, (d) => d.privacy.seen)
  const isConnected = useRelayConnected()
  const answer = useRef(() => {})

  useEffect(() => {
    if (!address || !isShown || !isConnected) return
    const signal = zerno.signals.open(address)
    let timer: ReturnType<typeof setInterval> | undefined
    let answering: ReturnType<typeof setTimeout> | undefined

    const send = (bytes: Uint8Array) => signal.send(bytes).catch(console.warn)
    const stop = () => {
      clearInterval(timer)
      clearTimeout(answering)
      timer = undefined
      answering = undefined
      return send(OFFLINE)
    }
    const update = () => {
      if (document.hidden) {
        stop()
        return
      }
      clearInterval(timer)
      timer = setInterval(() => send(ONLINE), ONLINE_REPEAT_MS)
      send(ONLINE)
    }
    answer.current = () => {
      if (!timer || answering) return
      // Not everyone at the same moment
      answering = setTimeout(() => {
        answering = undefined
        send(ONLINE)
      }, Math.random() * 1000)
    }

    update()
    document.addEventListener("visibilitychange", update)
    addEventListener("pagehide", stop)
    return () => {
      document.removeEventListener("visibilitychange", update)
      removeEventListener("pagehide", stop)
      answer.current = () => {}
      stop().finally(() => signal.close())
    }
  }, [zerno, address, isShown, isConnected])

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

  return answer
}

// MARK: useDevices

/** The devices that are online, and what to call when one signals */
function useDevices(answer: React.RefObject<() => void>) {
  const [devices, setDevices] = useState(NOBODY)
  const [online] = useState(
    () =>
      new SignalPeers<true>(ONLINE_GONE_MS, (peers) =>
        setDevices(new Set(peers.keys()))
      )
  )

  const arrive = useCallback(
    (device: string) => {
      const isNew = online.hear(device, true)
      // In a crowd everyone would answer everyone, the next signal is enough
      if (isNew && online.size <= MAX_ANSWERED) answer.current()
    },
    [answer, online]
  )
  const leave = useCallback((device: string) => online.leave(device), [online])

  return { devices, arrive, leave }
}

// MARK: Listener

interface ListenerProps {
  account: string
  address: string
  onArrive: (device: string) => void
  onLeave: (device: string) => void
}

/** Hears one account, so a new one does not open the others again */
function Listener({ account, address, onArrive, onLeave }: ListenerProps) {
  const zerno = useZerno()
  const owners = useDeviceOwners()
  const ownersRef = useRef(owners)
  useEffect(() => {
    ownersRef.current = owners
  }, [owners])

  useEffect(() => {
    const heard = new Set<string>()
    const signal = zerno.signals.open(address, ({ sender, bytes }) => {
      // Anyone who knows the address can send to it
      if (ownersRef.current.get(sender) !== account) return
      heard.add(sender)
      if (bytes[0] === ONLINE[0]) onArrive(sender)
      else onLeave(sender)
    })
    return () => {
      signal.close().catch(console.warn)
      for (const device of heard) onLeave(device)
    }
  }, [zerno, account, address, onArrive, onLeave])

  return null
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
// While typing it is said again this often, and forgotten without it
const TYPING_REPEAT_MS = 3000
const TYPING_GONE_MS = 8000

const TYPING = Uint8Array.of(1)
const IDLE = Uint8Array.of(0)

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
  const zerno = useZerno()
  const { workspace } = useAppContext()
  const address = useDocSelector(channel, (d) => d.typing)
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

  useEffect(() => {
    if (!isTyping || !isShown) return
    if (!isSignalAddress(address)) return
    const signal = zerno.signals.open(address)
    const send = (bytes: Uint8Array) => signal.send(bytes).catch(console.warn)
    send(TYPING)
    setOwnTyping(true)
    const repeat = setInterval(() => send(TYPING), TYPING_REPEAT_MS)
    return () => {
      clearInterval(repeat)
      setOwnTyping(false)
      send(IDLE).finally(() => signal.close())
    }
  }, [zerno, address, isTyping, isShown])

  return useTypers(channel)
}

/** Who is typing in the channel now */
export function useTypers(channel: DocHandle<ZernoChannel> | undefined) {
  const zerno = useZerno()
  const { account } = useAppContext()
  const owners = useDeviceOwners()
  const address = useDocSelector(channel, (d) => d.typing)
  const [devices, setDevices] = useState<string[]>([])

  useEffect(() => {
    if (!isSignalAddress(address)) return
    const typing = new SignalPeers<true>(TYPING_GONE_MS, (peers) =>
      setDevices([...peers.keys()])
    )
    const signal = zerno.signals.open(address, ({ sender, bytes }) => {
      if (bytes[0] === TYPING[0]) typing.hear(sender, true)
      else typing.leave(sender)
    })

    return () => {
      signal.close().catch(console.warn)
      typing.clear()
    }
  }, [zerno, address])

  const typers = new Set<string>()
  for (const device of devices) {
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
