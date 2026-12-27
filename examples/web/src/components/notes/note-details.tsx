import type { ReactNode } from "react"

import { Happened } from "@/components/happened"
import {
  countWords,
  lastTouch,
  type ZernoNote,
  type ZernoNoteInfo,
} from "@/service"

export interface NoteDetailsProps {
  info: ZernoNoteInfo
  note: ZernoNote
  /** Before the rest */
  children?: ReactNode
}

/** Under a note: who touched it and how long it is */
export function NoteDetails({ info, note, children }: NoteDetailsProps) {
  const words = countWords(note.text)
  const touch = lastTouch(info, note)

  return (
    <footer className="flex shrink-0 items-center gap-3 border-t px-4 py-2 text-xs text-muted-foreground">
      {children}
      <div className="min-w-0 flex-1">
        {touch.what === "Edited" && (
          <p className="truncate">
            <Happened what="Edited" at={touch.time} by={touch.author} />
          </p>
        )}
        <p className="truncate">
          <Happened what="Created" at={info.created} by={info.author} />
        </p>
      </div>
      <span className="shrink-0 self-end tabular-nums">
        <span className="text-foreground">{words}</span>{" "}
        {words === 1 ? "word" : "words"}
      </span>
    </footer>
  )
}
