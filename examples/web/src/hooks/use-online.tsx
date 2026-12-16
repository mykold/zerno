import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { useDocSelector, useZerno } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useDeviceOwners, useProfiles } from "@/hooks/use-profiles"
import { useRelayConnected } from "@/hooks/use-relay-connected"

const SIGNAL_MS = 15_000
// Three signals missed in a row
const GONE_MS = 45_000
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
  const isShown = useDocSelector(workspace, (d) => d.privacy?.online ?? false)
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
  const isShown = useDocSelector(workspace, (d) => d.privacy?.online ?? false)
  const isSeen = useDocSelector(workspace, (d) => d.privacy?.seen ?? false)
  const isConnected = useRelayConnected()
  const answer = useRef(() => {})

  useEffect(() => {
    if (!address || !isShown || !isConnected) return
    const channel = zerno.signals.open(address)
    let timer: ReturnType<typeof setInterval> | undefined
    let answering: ReturnType<typeof setTimeout> | undefined

    const send = (bytes: Uint8Array) => channel.send(bytes).catch(console.warn)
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
      timer = setInterval(() => send(ONLINE), SIGNAL_MS)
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
      stop().finally(() => channel.close())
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
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const leave = useCallback((device: string) => {
    clearTimeout(timers.current.get(device))
    if (!timers.current.delete(device)) return
    setDevices((devices) => {
      const left = new Set(devices)
      left.delete(device)
      return left
    })
  }, [])

  const arrive = useCallback(
    (device: string) => {
      if (!timers.current.has(device)) {
        // In a crowd everyone would answer everyone, the next signal is enough
        if (timers.current.size < MAX_ANSWERED) answer.current()
        setDevices((devices) => new Set(devices).add(device))
      }
      clearTimeout(timers.current.get(device))
      timers.current.set(
        device,
        setTimeout(() => leave(device), GONE_MS)
      )
    },
    [answer, leave]
  )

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
    const channel = zerno.signals.open(address, ({ sender, bytes }) => {
      // Anyone who knows the address can send to it
      if (ownersRef.current.get(sender) !== account) return
      heard.add(sender)
      if (bytes[0] === ONLINE[0]) onArrive(sender)
      else onLeave(sender)
    })
    return () => {
      channel.close().catch(console.warn)
      for (const device of heard) onLeave(device)
    }
  }, [zerno, account, address, onArrive, onLeave])

  return null
}

// MARK: Hooks

/* eslint-disable react-refresh/only-export-components */

/** The accounts that have Zerno on screen now */
export function useOnline(): Set<string /* Account id */> {
  return useContext(OnlineContext)
}

export function useOnlineDevices(): Set<string> {
  return useContext(OnlineDevicesContext)
}
