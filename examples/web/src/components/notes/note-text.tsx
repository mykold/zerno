import { useEffect, useRef } from "react"
import {
  EditorState,
  StateEffect,
  StateField,
  type Extension,
  type Range,
} from "@codemirror/state"
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view"

import { useEmbedCards } from "@/components/notes/embed-cards"
import { useOpenLink } from "@/hooks/links"
import { embeds } from "@/lib/editor/embeds"
import { liveMarkdown } from "@/lib/editor/markdown"
import { embedsIn } from "@/lib/note-embeds"
import type { HistoryText } from "@/lib/note-history"

import "@/lib/editor/editor.css"

const showChanges = StateEffect.define<HistoryText["changes"]>()

const KINDS = {
  added: Decoration.mark({ class: "note-added", tagName: "ins" }),
  removed: Decoration.mark({ class: "note-removed", tagName: "del" }),
}

// A mark does not reach the cards in it
const LINES = {
  added: Decoration.line({ class: "note-line-added" }),
  removed: Decoration.line({ class: "note-line-removed" }),
}

const changed = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    for (const effect of tr.effects) {
      if (!effect.is(showChanges)) continue
      const ranges: Range<Decoration>[] = []
      for (const { from, to, kind } of effect.value) {
        ranges.push(KINDS[kind].range(from, to))
        const line = tr.newDoc.lineAt(from)
        if (embedsIn(line.text).length > 0) {
          ranges.push(LINES[kind].range(line.from))
        }
      }
      return Decoration.set(ranges, true)
    }
    return marks
  },
  provide: (field) => EditorView.decorations.from(field),
})

const READ_ONLY: Extension = [
  EditorState.readOnly.of(true),
  EditorView.editable.of(false),
  EditorView.lineWrapping,
  EditorView.contentAttributes.of({ "aria-label": "Text of this version" }),
  changed,
]

/** The text of a version, drawn as in the note */
export default function NoteText({ text, changes }: HistoryText) {
  const [cards, show] = useEmbedCards()
  const open = useOpenLink()
  const parent = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView>(null)

  useEffect(() => {
    const view = new EditorView({
      parent: parent.current!,
      extensions: [READ_ONLY, embeds(show, open), liveMarkdown(open)],
    })
    editor.current = view
    return () => view.destroy()
  }, [show, open])

  useEffect(() => {
    const view = editor.current!
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text },
      effects: showChanges.of(changes),
    })
  }, [show, open, text, changes])

  return (
    <>
      <div ref={parent} className="live-text note-text text-base leading-7" />
      {cards}
    </>
  )
}
