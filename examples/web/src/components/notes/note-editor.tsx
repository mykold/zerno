import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands"
import { EditorState } from "@codemirror/state"
import { EditorView, keymap, placeholder } from "@codemirror/view"
import { useDocText, useZerno, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useNames } from "@/hooks/accounts"
import { useOpenPath } from "@/hooks/links"
import { useLiveText, type LiveState } from "@/hooks/live-text"
import type { NotePresence } from "@/hooks/note-presence"
import { pathInApp } from "@/lib/channel-link"
import { liveMarkdown } from "@/lib/editor/markdown"
import {
  editorPeople,
  showPeople,
  type EditorPerson,
} from "@/lib/editor/people"
import { findPlace } from "@/lib/live-text"
import type { ZernoNote } from "@/service"
import { accountColor } from "@/utilities"
import { cn } from "cn"

import "@/lib/editor/editor.css"

// The same in the textarea and in the copy that gives it its height
const TITLE = "px-6 pt-6 pb-1 text-xl leading-8 font-semibold"

const EDITOR = [
  EditorState.lineSeparator.of("\n"),
  EditorView.clipboardInputFilter.of((text) => text.replace(/\r\n?/g, "\n")),
  EditorView.lineWrapping,
  EditorView.contentAttributes.of({
    "aria-label": "Text",
    spellcheck: "true",
    autocorrect: "on",
    autocapitalize: "sentences",
  }),
  history(),
  keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
  editorPeople,
]

export interface NoteEditorProps {
  note: DocHandle<ZernoNote>
  doc: ZernoNote
  canWrite: boolean
  people: NotePresence[]
  onShare: (state: LiveState) => void
}

export default function NoteEditor({
  note,
  doc,
  canWrite,
  people,
  onShare,
}: NoteEditorProps) {
  const zerno = useZerno()
  const { account } = useAppContext()
  const nameOf = useNames()
  const openPath = useOpenPath()
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const [title, setTitle] = useDocText(note, ["title"], titleRef, {
    message: account,
  })

  const extensions = useMemo(() => {
    const open = (href: string) => {
      const path = pathInApp(href)
      if (path) openPath(path)
      else window.open(href, "_blank", "noopener,noreferrer")
    }
    const empty = canWrite ? "Write something" : "Nothing here yet"
    return [EDITOR, placeholder(empty), liveMarkdown(open)]
  }, [openPath, canWrite])

  const { ref, editor, view, fresh } = useLiveText({
    handle: note,
    field: "text",
    device: zerno.identity.id,
    others: people,
    message: account,
    canWrite,
    extensions,
    onShare,
  })

  useLayoutEffect(() => {
    const shown: EditorPerson[] = []
    const colors = new Map<string /* Device */, string>()
    for (const { id, device, selection } of people) {
      const color = accountColor(id)
      colors.set(device, color)
      if (!selection) continue
      const start = findPlace(view, selection.start, device)
      const end = findPlace(view, selection.end, device)
      if (start === undefined || end === undefined) continue
      shown.push({ device, name: nameOf(id), color, start, end })
    }
    const words = fresh.map((words) => ({
      ...words,
      color: words.device && colors.get(words.device),
    }))
    editor.current!.dispatch({
      effects: showPeople.of({ people: shown, fresh: words }),
    })
  }, [editor, extensions, view, fresh, people, nameOf])

  const isNew = useRef(!doc.title && !doc.text)
  useEffect(() => {
    if (isNew.current) titleRef.current?.focus()
  }, [])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto">
      <div className="relative shrink-0">
        <div
          aria-hidden
          className={cn(
            TITLE,
            "pointer-events-none wrap-break-word whitespace-pre-wrap text-transparent select-none"
          )}
        >
          {title}
          {"\u200b"}
        </div>
        <textarea
          ref={titleRef}
          rows={1}
          value={title}
          readOnly={!canWrite}
          onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return
            e.preventDefault()
            editor.current?.focus()
          }}
          aria-label="Title"
          placeholder={canWrite ? "Title" : "Untitled"}
          className={cn(
            TITLE,
            "absolute inset-0 size-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-muted-foreground/60"
          )}
        />
      </div>
      <div
        ref={ref}
        className="note-text flex-1 shrink-0 text-base leading-7"
      />
    </div>
  )
}
