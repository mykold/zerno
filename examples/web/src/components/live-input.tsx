import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type Ref,
  type RefObject,
} from "react"
import { flushSync } from "react-dom"
import { history, historyKeymap, standardKeymap } from "@codemirror/commands"
import {
  Annotation,
  Compartment,
  EditorState,
  Transaction,
} from "@codemirror/state"
import {
  EditorView,
  keymap,
  placeholder as placeholderOf,
} from "@codemirror/view"
import type { TextField } from "zerno-react"
import { cn } from "cn"

import { useOpenLink } from "@/hooks/links"
import { liveMarkdown } from "@/lib/editor/markdown"

import "@/lib/editor/editor.css"

/** What a `<textarea>` can do, for the hooks that know only about one */
export interface LiveField extends TextField {
  /** Where the focus is */
  readonly element: HTMLElement
  focus: () => void
}

export interface LiveInputProps {
  ref: Ref<LiveField>
  value: string
  onChange: (field: LiveField) => void
  onSelect?: (field: LiveField) => void
  /** Before the editor, which leaves alone what is prevented */
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void
  label: string
  placeholder?: string
  autoFocus?: boolean
  className?: string
  "data-tour"?: string
}

/** It came from `value`, not typed here */
const isReceived = Annotation.define<true>()

const placeholders = new Compartment()

const EDITOR = [
  EditorState.lineSeparator.of("\n"),
  EditorView.clipboardInputFilter.of((text) => text.replace(/\r\n?/g, "\n")),
  EditorView.lineWrapping,
  history(),
  // Not the default ones, the app has Alt+ArrowUp and Ctrl+/ itself. A key
  // that did nothing here goes on to the app: Shift+ArrowUp selects messages
  keymap.of(
    [...standardKeymap, ...historyKeymap].map((binding) => ({
      ...binding,
      preventDefault: false,
    }))
  ),
]

function fieldOf(editor: RefObject<EditorView | null>): LiveField {
  return {
    get element() {
      return editor.current!.contentDOM
    },
    get value() {
      return editor.current!.state.doc.toString()
    },
    get selectionStart() {
      return editor.current!.state.selection.main.from
    },
    get selectionEnd() {
      return editor.current!.state.selection.main.to
    },
    setSelectionRange(anchor, head) {
      const view = editor.current!
      view.dispatch({
        selection: { anchor, head },
        scrollIntoView: view.hasFocus,
      })
    },
    focus() {
      editor.current!.focus()
    },
  }
}

/** A `<textarea>` that shows Markdown and emoji the way they look */
export function LiveInput({
  ref,
  value,
  onChange,
  onSelect,
  onKeyDown,
  label,
  placeholder = "",
  autoFocus,
  className,
  ...props
}: LiveInputProps) {
  const open = useOpenLink()
  const parent = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView>(null)
  const latest = useRef({ value, onChange, onSelect, open })
  useLayoutEffect(() => {
    latest.current = { value, onChange, onSelect, open }
  })

  useLayoutEffect(() => {
    const { value } = latest.current
    const field = fieldOf(editor)
    const view = new EditorView({
      parent: parent.current!,
      doc: value,
      selection: { anchor: value.length },
      extensions: [
        EDITOR,
        placeholders.of([]),
        EditorView.contentAttributes.of({
          "aria-label": label,
          spellcheck: "true",
          autocorrect: "on",
          autocapitalize: "sentences",
        }),
        liveMarkdown((href) => latest.current.open(href)),
        EditorView.updateListener.of((update) => {
          const isTyped =
            update.docChanged &&
            !update.transactions.some((tr) => tr.annotation(isReceived))
          // Rendered at once, or an older `value` takes the next letter away
          if (isTyped) flushSync(() => latest.current.onChange(field))
          if (update.selectionSet) latest.current.onSelect?.(field)
        }),
      ],
    })
    editor.current = view
    return () => view.destroy()
  }, [label])

  useImperativeHandle(ref, () => fieldOf(editor), [])

  useLayoutEffect(() => {
    const { state } = editor.current!
    if (state.doc.toString() === value) return
    editor.current!.dispatch({
      changes: { from: 0, to: state.doc.length, insert: value },
      selection: { anchor: value.length },
      annotations: [isReceived.of(true), Transaction.addToHistory.of(false)],
    })
  }, [value])

  useLayoutEffect(() => {
    editor.current!.dispatch({
      effects: placeholders.reconfigure(placeholderOf(placeholder)),
    })
  }, [placeholder, label])

  useEffect(() => {
    if (autoFocus) editor.current!.focus()
  }, [autoFocus])

  return (
    <div
      ref={parent}
      onKeyDownCapture={onKeyDown}
      className={cn("live-text", className)}
      {...props}
    />
  )
}
