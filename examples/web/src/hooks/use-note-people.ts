import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { AutomergeUrl } from "zerno-core"
import {
  isSignalAddress,
  useDocSelector,
  useZerno,
  type DocHandle,
} from "zerno-react"

import { useAppContext } from "@/app-context"
import type { LiveState } from "@/hooks/use-live-text"
import { useDeviceOwners } from "@/hooks/use-profiles"
import type { LiveEdit, LivePlace } from "@/lib/live-text"
import { DEFAULT_PRIVACY, type ZernoChannel } from "@/service"

const REPEAT_MS = 5000
const GONE_MS = 12_000
// Typing feels immediate and a fast typist does not flood the relay
const SHARE_MS = 50

/** Someone who has the note open, with what they are typing in it */
interface Here extends LiveState {
  note: AutomergeUrl
}

export interface NotePerson extends Here {
  id: string /* Account id */
  device: string
}

// MARK: Reading what their client sent

function isPlace(value: unknown): value is LivePlace {
  if (value === null) return true
  const { cursor, offset, typed } = (value ?? {}) as Record<string, unknown>
  if (typeof typed === "number") return typed >= 0
  return typeof cursor === "string" && typeof offset === "number"
}

function isEdit(value: unknown): value is LiveEdit {
  const { from, to, text } = (value ?? {}) as Record<string, unknown>
  return isPlace(from) && isPlace(to) && typeof text === "string"
}

/** `undefined` when they left, or sent something else */
function read(bytes: Uint8Array): Here | undefined {
  try {
    const { note, edits, selection } = JSON.parse(
      new TextDecoder().decode(bytes)
    )
    if (typeof note !== "string" || !Array.isArray(edits)) return undefined
    const here: Here = {
      note: note as AutomergeUrl,
      edits: edits.filter(isEdit),
    }
    if (selection && isPlace(selection.start) && isPlace(selection.end)) {
      here.selection = selection
    }
    return here
  } catch {
    return undefined
  }
}

// MARK: useNotePeople

/**
 * Who else is in the notes of the channel and what they type, with a function
 * that tells them about you. Nothing is sent if you hide when you are online.
 */
export function useNotePeople(
  channel: DocHandle<ZernoChannel>,
  note: AutomergeUrl | undefined,
  canWrite: boolean
): [NotePerson[], (state: LiveState) => void] {
  const zerno = useZerno()
  const { workspace, account } = useAppContext()
  const owners = useDeviceOwners()
  const isShown = useDocSelector(
    workspace,
    (d) => (d.privacy ?? DEFAULT_PRIVACY).online
  )
  const address = useDocSelector(channel, (d) => d.live?.address)
  const key = useDocSelector(channel, (d) => d.live?.key)
  const [heard, setHeard] = useState(new Map<string /* Device */, Here>())
  const mine = useRef<Here>(undefined)
  const tell = useRef<() => void>(undefined)

  useEffect(() => {
    if (address || !canWrite) return
    // A channel made before notes
    const live = { address: zerno.signals.address(), key: zerno.signals.key() }
    channel.change((d) => (d.live ??= live)).catch(console.error)
  }, [zerno, channel, address, canWrite])

  useEffect(() => {
    mine.current = note && { note, edits: [] }
    tell.current?.()
  }, [note])

  useEffect(() => {
    if (!isSignalAddress(address) || !key) return
    const people = new Map<string, Here>()
    const timers = new Map<string, ReturnType<typeof setTimeout>>()

    const remove = (device: string) => {
      clearTimeout(timers.get(device))
      timers.delete(device)
      if (people.delete(device)) setHeard(new Map(people))
    }
    const signals = zerno.signals.open(
      address,
      ({ sender, bytes }) => {
        const here = read(bytes)
        if (!here) {
          remove(sender)
          return
        }
        const isNew = !people.has(sender)
        clearTimeout(timers.get(sender))
        timers.set(
          sender,
          setTimeout(() => remove(sender), GONE_MS)
        )
        people.set(sender, here)
        setHeard(new Map(people))
        // They came after us and have not heard us yet
        if (isNew && mine.current) send(mine.current)
      },
      key
    )
    const send = async (here: Here | undefined) => {
      if (!isShown) return
      const json = new TextEncoder().encode(JSON.stringify(here ?? {}))
      await signals.send(json).catch(console.warn)
    }
    tell.current = () => send(mine.current)
    if (mine.current) send(mine.current)
    const repeat = setInterval(() => {
      if (mine.current) send(mine.current)
    }, REPEAT_MS)

    return () => {
      clearInterval(repeat)
      for (const timer of timers.values()) clearTimeout(timer)
      setHeard(new Map())
      tell.current = undefined
      send(undefined)
        .then(() => signals.close())
        .catch(console.warn)
    }
  }, [zerno, address, key, isShown])

  const sharing = useRef<ReturnType<typeof setTimeout>>(undefined)
  const share = useCallback((state: LiveState) => {
    if (!mine.current) return
    const before = mine.current
    const next = { note: before.note, ...state }
    if (JSON.stringify(next) === JSON.stringify(before)) return
    mine.current = next
    // What was written has to be told before the document comes with it, or
    // they see it twice for a moment
    const isWritten = next.edits[0]?.until !== before.edits[0]?.until
    if (sharing.current && !isWritten) return
    clearTimeout(sharing.current)
    tell.current?.()
    sharing.current = setTimeout(() => {
      sharing.current = undefined
      if (mine.current !== next) tell.current?.()
    }, SHARE_MS)
  }, [])

  const people = useMemo(() => {
    const people: NotePerson[] = []
    for (const [device, here] of heard) {
      const id = owners.get(device)
      if (id && id !== account) people.push({ ...here, id, device })
    }
    return people
  }, [heard, owners, account])
  return [people, share]
}
