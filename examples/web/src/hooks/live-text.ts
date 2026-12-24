import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import * as Automerge from "@automerge/automerge"
import {
  Annotation,
  EditorSelection,
  EditorState,
  Transaction,
  type Extension,
} from "@codemirror/state"
import { EditorView, type ViewUpdate } from "@codemirror/view"
import { findCaret, type DocHandle } from "zerno-react"

import {
  findChange,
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
} from "@/lib/live-text"

// A change is stored forever, so typing is written once it pauses
const PAUSE_MS = 1000
const LONGEST_MS = 5000

/** What came from the document or from the others, not typed here */
const isReceived = Annotation.define<true>()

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
 * An editor of the text in `field`, together with what the others are typing.
 * It lives in the element that gets `ref` and shows `view`, where `fresh` are
 * the words of others that have just come.
 */
export function useLiveText<T>({
  handle,
  field,
  device,
  others,
  message,
  canWrite,
  extensions,
  onShare,
}: {
  handle: DocHandle<T>
  field: keyof T & string
  device: string /* This one */
  others: LiveEdits[]
  message: string /* Stored with every change */
  canWrite: boolean
  extensions: Extension /* Another one makes the editor again */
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

  // MARK: The editor

  const editor = useRef<EditorView>(null)
  // What is in the editor
  const shown = useRef({ view, theirs })
  const share = useRef<() => void>(undefined)

  const onUpdate = useCallback(
    (changed: ViewUpdate) => {
      const { docChanged, transactions, changes, state } = changed
      const isTyped =
        docChanged && !transactions.some((tr) => tr.annotation(isReceived))
      if (isTyped) {
        let [from, to, end] = [Infinity, 0, 0]
        changes.iterChangedRanges((fromA, toA, _, toB) => {
          from = Math.min(from, fromA)
          to = toA
          end = toB
        })
        const change = { from, to, text: state.sliceDoc(from, end) }

        const { view, theirs } = shown.current
        let edit = typeInto(view, change, device, now.current.edit)
        if (!edit) {
          // Somewhere else in the text: it looks the same once this is written
          write()
          const view = viewLiveText(now.current.doc, field, theirs)
          edit = typeInto(view, change, device, undefined)!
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
      if (changed.selectionSet || changed.focusChanged) share.current?.()
    },
    [device, field, update, write, writeLater]
  )

  const ref = useCallback(
    (parent: HTMLElement | null) => {
      if (!parent) return
      const composing = EditorView.domEventHandlers({
        compositionstart: () => {
          update({ composing: shown.current.theirs })
        },
        compositionend: () => {
          // The editor reads the last letters after this
          setTimeout(() => {
            if (editor.current !== view || view.composing) return
            update({
              composing: undefined,
              doc: handle.fullDoc() as Automerge.Doc<T>,
            })
            if (now.current.edit) writeLater()
          })
        },
      })
      const view = new EditorView({
        parent,
        doc: shown.current.view.text,
        extensions: [
          EditorState.readOnly.of(!canWrite),
          EditorView.editable.of(canWrite),
          EditorView.updateListener.of(onUpdate),
          composing,
          extensions,
        ],
      })
      editor.current = view
      return () => {
        view.destroy()
        editor.current = null
      }
    },
    [handle, canWrite, extensions, onUpdate, update, writeLater]
  )

  useLayoutEffect(() => {
    const before = shown.current.view
    shown.current = { view, theirs }
    const { state } = editor.current!
    const text = state.doc.toString()
    if (text === view.text) return

    const move = (position: number) => {
      const place = placeAt(before, position, device)
      const found = place !== undefined && findPlace(view, place, device)
      if (typeof found === "number") return found
      return shiftPosition(position, text, view.text)
    }
    const { anchor, head } = state.selection.main
    const { from, to, text: insert } = findChange(text, view.text)
    editor.current!.dispatch({
      changes: { from, to, insert },
      selection: EditorSelection.range(move(anchor), move(head)),
      annotations: [isReceived.of(true), Transaction.addToHistory.of(false)],
    })
  }, [view, theirs, device])

  // MARK: Telling the others

  useEffect(() => {
    share.current = () => {
      const { view } = shown.current
      const state: LiveState = { edits: toShare(doc, field, written, edit) }
      const { hasFocus, state: shownState } = editor.current!
      if (hasFocus && shownState.doc.length === view.text.length) {
        const { from, to } = shownState.selection.main
        const start = placeAt(view, from, device)
        const end = placeAt(view, to, device)
        if (start !== undefined && end !== undefined) {
          state.selection = { start, end }
        }
      }
      onShare(state)
    }
    share.current()
  }, [doc, field, device, written, edit, onShare])

  return { ref, editor, view, fresh: shownFresh.fresh }
}
