import {
  createContext,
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
  const devices = useListen(useBroadcast())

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

// MARK: useListen

/** The devices that are online, each heard on the address of its owner */
function useListen(answer: React.RefObject<() => void>): Set<string> {
  const zerno = useZerno()
  const profiles = useProfiles()
  const owners = useDeviceOwners()
  const [devices, setDevices] = useState(NOBODY)

  // A string, so a new avatar does not open everything again
  const addresses: string[] = []
  for (const [id, { online }] of profiles) {
    if (online) addresses.push(`${id} ${online}`)
  }
  const addressesKey = addresses.sort().join("\n")

  const ownersRef = useRef(owners)
  useEffect(() => {
    ownersRef.current = owners
  }, [owners])

  useEffect(() => {
    if (!addressesKey) return
    const timers = new Map<string, ReturnType<typeof setTimeout>>()
    const channels = addressesKey.split("\n").map((line) => {
      const [account, address] = line.split(" ")
      return zerno.signals.open(address, ({ sender, bytes }) => {
        // Anyone who knows the address can send to it
        if (ownersRef.current.get(sender) !== account) return
        if (bytes[0] === ONLINE[0]) arrive(sender)
        else leave(sender)
      })
    })

    const arrive = (device: string) => {
      if (!timers.has(device)) {
        answer.current()
        setDevices((devices) => new Set(devices).add(device))
      }
      clearTimeout(timers.get(device))
      timers.set(
        device,
        setTimeout(() => leave(device), GONE_MS)
      )
    }
    const leave = (device: string) => {
      clearTimeout(timers.get(device))
      if (!timers.delete(device)) return
      setDevices((devices) => {
        const left = new Set(devices)
        left.delete(device)
        return left
      })
    }

    return () => {
      for (const channel of channels) channel.close().catch(console.warn)
      for (const timer of timers.values()) clearTimeout(timer)
      setDevices(NOBODY)
    }
  }, [zerno, addressesKey, answer])

  return devices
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
