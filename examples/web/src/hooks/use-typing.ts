import { useEffect, useRef, useState } from "react"
import {
  isSignalAddress,
  useDocSelector,
  useZerno,
  type DocHandle,
} from "zerno-react"

import { useAppContext } from "@/app-context"
import { setOwnTyping } from "@/hooks/use-own-status"
import { useDeviceOwners } from "@/hooks/use-profiles"
import { DEFAULT_PRIVACY, type ZernoChannel } from "@/service"

const IDLE_MS = 3000
// While typing it is said again this often, and forgotten without it
const REPEAT_MS = 3000
const GONE_MS = 8000

const TYPING = Uint8Array.of(1)
const IDLE = Uint8Array.of(0)

/**
 * Tells the channel while `draft` is being typed, unless you turned it off,
 * and returns who else is typing. Nothing is sent while the draft is idle.
 *
 * @example
 * const [draft, setDraft] = useState("")
 * const typers = useTyping(channelHandle, draft.trim())
 */
export function useTyping(
  handle: DocHandle<ZernoChannel>,
  draft: string
): string[] {
  const zerno = useZerno()
  const { workspace } = useAppContext()
  const address = useDocSelector(handle, (d) => d.typing)
  const isShown = useDocSelector(
    workspace,
    (d) => (d.privacy ?? DEFAULT_PRIVACY).typing
  )
  const [isTyping, setIsTyping] = useState(false)

  // The draft a channel opens with was typed earlier
  const lastRef = useRef(draft)
  useEffect(() => {
    if (lastRef.current === draft) return
    lastRef.current = draft
    setIsTyping(draft !== "")
    const idle = setTimeout(() => setIsTyping(false), IDLE_MS)
    return () => clearTimeout(idle)
  }, [draft])

  useEffect(() => {
    if (!isTyping || !isShown) return
    if (!isSignalAddress(address)) {
      // A channel made before there was an address
      const typing = zerno.signals.address()
      handle.change((d) => (d.typing = typing)).catch(console.error)
      return
    }
    const channel = zerno.signals.open(address)
    const send = (bytes: Uint8Array) => channel.send(bytes).catch(console.warn)
    send(TYPING)
    setOwnTyping(true)
    const repeat = setInterval(() => send(TYPING), REPEAT_MS)
    return () => {
      clearInterval(repeat)
      setOwnTyping(false)
      send(IDLE).finally(() => channel.close())
    }
  }, [zerno, handle, address, isTyping, isShown])

  return useTypers(handle)
}

/** Who is typing in the channel now */
export function useTypers(handle: DocHandle<ZernoChannel> | undefined) {
  const zerno = useZerno()
  const { account } = useAppContext()
  const owners = useDeviceOwners()
  const address = useDocSelector(handle, (d) => d.typing)
  const [devices, setDevices] = useState<string[]>([])

  useEffect(() => {
    if (!isSignalAddress(address)) return
    const timers = new Map<string, ReturnType<typeof setTimeout>>()

    const stop = (device: string) => {
      clearTimeout(timers.get(device))
      if (timers.delete(device)) setDevices([...timers.keys()])
    }
    const channel = zerno.signals.open(address, ({ sender, bytes }) => {
      if (bytes[0] !== TYPING[0]) {
        stop(sender)
        return
      }
      const isNew = !timers.has(sender)
      clearTimeout(timers.get(sender))
      timers.set(
        sender,
        setTimeout(() => stop(sender), GONE_MS)
      )
      if (isNew) setDevices([...timers.keys()])
    })

    return () => {
      channel.close().catch(console.warn)
      for (const timer of timers.values()) clearTimeout(timer)
      setDevices([])
    }
  }, [zerno, address])

  const typers = new Set<string>()
  for (const device of devices) {
    const owner = owners.get(device)
    if (owner && owner !== account) typers.add(owner)
  }
  return [...typers]
}
