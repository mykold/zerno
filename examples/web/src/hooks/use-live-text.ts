import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import * as Automerge from "@automerge/automerge"
import { findCaret, type DocHandle } from "zerno-react"

import {
  findPlace,
  freshWords,
  placeAt,
  shiftPosition,
  toShare,
  typeInto,
  viewLiveText,
  type FreshWords,
  type LiveEdit,
  type LiveEdits,
  type LivePlace,
  type LiveView,
} from "@/lib/live-text"

// A change is stored forever, so typing is written once it pauses
const PAUSE_MS = 1000
const LONGEST_MS = 5000

export interface LiveSelection {
  start: LivePlace
  end: LivePlace
}

/** What the others need to show the text and the caret as they are here */
export interface LiveState {
  edits: LiveEdit[]
  selection?: LiveSelection
}

interface Typing<T> {
  doc: Automerge.Doc<T>
  edit?: LiveEdit
  written?: LiveEdit
  /** A keyboard that is composing a word loses it if the text changes */
  composing?: LiveEdits[]
}

function toEdits(device: string, edit: LiveEdit | undefined): LiveEdits {
  return { device, edits: edit ? [edit] : [] }
}

/**
 * Binds a `<textarea>` to the text in `field`, together with what the others
 * are typing. Spread `props` on it, and show `view` behind it, where `fresh` are
 * the words of others that have just come.
 */
export function useLiveText<T>({
  handle,
  field,
  device,
  others,
  message,
  onShare,
}: {
  handle: DocHandle<T>
  field: keyof T & string
  device: string /* This one */
  others: LiveEdits[]
  message: string /* Stored with every change */
  onShare: (state: LiveState) => void
}) {
  const [typing, setTyping] = useState<Typing<T>>(() => ({
    doc: handle.fullDoc() as Automerge.Doc<T>,
  }))
  // What is true now, the state is what is shown
  const now = useRef(typing)
  const update = useCallback((changes: Partial<Typing<T>>) => {
    now.current = { ...now.current, ...changes }
    setTyping(now.current)
  }, [])

  const { doc, edit, written } = typing
  const theirs = typing.composing ?? others
  const view = useMemo(
    () => viewLiveText(doc, field, [...theirs, toEdits(device, edit)]),
    [doc, field, theirs, device, edit]
  )

  const [shownFresh, setShownFresh] = useState({
    view,
    fresh: [] as FreshWords[],
  })
  if (shownFresh.view !== view) {
    const fresh = freshWords(shownFresh.view, view, shownFresh.fresh, device)
    setShownFresh({ view, fresh })
  }

  // MARK: Writing

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const started = useRef(0)

  const write = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = undefined
    const { edit } = now.current
    if (!edit) return
    now.current = { ...now.current, edit: undefined }
    handle.change(
      (d: T) => {
        const doc = d as Automerge.Doc<T>
        const from = findCaret(doc, [field], edit.from)
        const to = Math.max(from, findCaret(doc, [field], edit.to))
        Automerge.splice(doc, [field], from, to - from, edit.text)
      },
      { message }
    )
    const doc = handle.fullDoc() as Automerge.Doc<T>
    update({ doc, written: { ...edit, until: Automerge.getHeads(doc) } })
  }, [handle, field, message, update])

  const writeLater = useCallback(() => {
    if (!timer.current) started.current = Date.now()
    clearTimeout(timer.current)
    const left = started.current + LONGEST_MS - Date.now()
    timer.current = setTimeout(
      () => {
        // Composing a word ends with another call
        if (!now.current.composing) write()
      },
      Math.max(0, Math.min(PAUSE_MS, left))
    )
  }, [write])

  useEffect(() => {
    const onChange = () => {
      if (now.current.composing) return
      update({ doc: handle.fullDoc() as Automerge.Doc<T> })
    }
    const onHide = () => {
      if (document.hidden) write()
    }
    onChange()
    handle.on("change", onChange)
    document.addEventListener("visibilitychange", onHide)
    return () => {
      handle.removeListener("change", onChange)
      document.removeEventListener("visibilitychange", onHide)
      write()
    }
  }, [handle, update, write])

  // MARK: The textarea

  const textarea = useRef<HTMLTextAreaElement>(null)
  // What is in the textarea
  const shown = useRef<{ view: LiveView<T>; theirs: LiveEdits[] }>(undefined)
  useLayoutEffect(() => {
    const before = shown.current?.view
    shown.current = { view, theirs }
    const element = textarea.current
    if (!element || element.value === view.text) return

    const { value, selectionStart, selectionEnd } = element
    const move = (position: number) => {
      if (!before) return position
      const place = placeAt(before, position, device)
      const found = place !== undefined && findPlace(view, place, device)
      if (typeof found === "number") return found
      return shiftPosition(position, value, view.text)
    }
    const start = move(selectionStart)
    const end = move(selectionEnd)
    element.value = view.text
    if (document.activeElement === element)
      element.setSelectionRange(start, end)
  }, [view, theirs, device])

  const onChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const { value, selectionStart } = e.target
    const { view, theirs } = shown.current!
    let edit = typeInto(view, value, selectionStart, device, now.current.edit)
    if (!edit) {
      // Somewhere else in the text: it looks the same once this is written
      write()
      const view = viewLiveText(now.current.doc, field, theirs)
      edit = typeInto(view, value, selectionStart, device, undefined)!
    }
    // Their words may come before the next render
    shown.current = {
      view: viewLiveText(now.current.doc, field, [
        ...theirs,
        toEdits(device, edit),
      ]),
      theirs,
    }
    update({ edit })
    writeLater()
  }

  // MARK: Telling the others

  useEffect(() => {
    const share = () => {
      const element = textarea.current
      const view = shown.current?.view
      if (!element || !view) return
      const state: LiveState = { edits: toShare(doc, field, written, edit) }
      if (document.activeElement === element && element.value === view.text) {
        const start = placeAt(view, element.selectionStart, device)
        const end = placeAt(view, element.selectionEnd, device)
        if (start !== undefined && end !== undefined) {
          state.selection = { start, end }
        }
      }
      onShare(state)
    }
    share()
    document.addEventListener("selectionchange", share)
    return () => document.removeEventListener("selectionchange", share)
  }, [doc, field, device, written, edit, onShare])

  return {
    view,
    fresh: shownFresh.fresh,
    textarea,
    props: {
      onChange,
      onCompositionStart: () => update({ composing: others }),
      onCompositionEnd: () => {
        update({
          composing: undefined,
          doc: handle.fullDoc() as Automerge.Doc<T>,
        })
        if (now.current.edit) writeLater()
      },
    },
  }
}
