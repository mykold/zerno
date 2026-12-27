import { useCallback, useEffect, useMemo, useRef } from "react"
import type { AutomergeUrl } from "zerno-core"
import { useDocSelector, usePresence, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import type { LiveState } from "@/hooks/live-text"
import { useDeviceOwners } from "@/hooks/accounts"
import type { LiveEdit, LivePlace } from "@/lib/live-text"
import type { ZernoChannel } from "@/service"

const REPEAT_MS = 5000

/** Someone who has the note open, with what they are typing in it */
interface Here extends LiveState {
  noteUrl: AutomergeUrl
}

export interface NotePresence extends Here {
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

function readHere(value: unknown): Here | undefined {
  const { noteUrl, edits, selection } = (value ?? {}) as Partial<Here>
  if (typeof noteUrl !== "string" || !Array.isArray(edits)) return undefined
  const here: Here = {
    noteUrl,
    edits: edits.filter(isEdit),
  }
  if (selection && isPlace(selection.start) && isPlace(selection.end)) {
    here.selection = selection
  }
  return here
}

// MARK: useNotePresence

/**
 * Who else is in the notes of the channel and what they type, with a function
 * that tells them about you. Nothing is sent if you hide when you are online.
 */
export function useNotePresence(
  channel: DocHandle<ZernoChannel>,
  noteUrl: AutomergeUrl | undefined
): [NotePresence[], (state: LiveState) => void] {
  const { workspace, account } = useAppContext()
  const owners = useDeviceOwners()
  const isShown = useDocSelector(workspace, (d) => d.privacy.online)
  const live = useDocSelector(channel, (d) => d.live)
  const [heard, tell] = usePresence({
    address: live?.key && live.address,
    key: live?.key,
    repeatMs: REPEAT_MS,
    read: readHere,
  })
  const mine = useRef<Here>(undefined)

  useEffect(() => {
    mine.current = isShown && noteUrl ? { noteUrl, edits: [] } : undefined
    tell(mine.current)
  }, [tell, noteUrl, isShown])

  const share = useCallback(
    (state: LiveState) => {
      const before = mine.current
      if (!before) return
      const next = { noteUrl: before.noteUrl, ...state }
      mine.current = next
      // What was written has to be told before the document comes with it, or
      // they see it twice for a moment
      tell(next, next.edits[0]?.until !== before.edits[0]?.until)
    },
    [tell]
  )

  const people = useMemo(() => {
    const people: NotePresence[] = []
    for (const [device, here] of heard) {
      const id = owners.get(device)
      if (id && id !== account) people.push({ ...here, id, device })
    }
    return people
  }, [heard, owners, account])
  return [people, share]
}
