import { embedsIn } from "./note-embeds.js"
import type { NotePart } from "@/service"

export interface HistoryText {
  text: string
  changes: { from: number; to: number; kind: "added" | "removed" }[]
}

// What is in a box is not seen, so the whole line of it is marked
const TASK = /^\s*[-*+]\s+\[[ xX]*\]/

/**
 * One text with what was added and what was removed. A line with cards comes
 * twice when it changed, half of an address shows nothing
 */
export function historyText(parts: NotePart[]): HistoryText {
  const lines: NotePart[][] = [[]]
  for (const { kind, text } of parts) {
    for (const [i, piece] of text.split("\n").entries()) {
      if (i > 0) {
        lines.at(-1)!.push({ kind, text: "\n" })
        lines.push([])
      }
      if (piece) lines.at(-1)!.push({ kind, text: piece })
    }
  }

  const shown: HistoryText = { text: "", changes: [] }
  const add = (kind: NotePart["kind"], text: string) => {
    const from = shown.text.length
    shown.text += text
    if (kind !== "same") {
      shown.changes.push({ from, to: shown.text.length, kind })
    }
  }

  for (const line of lines) {
    const end = line.at(-1)?.text === "\n" ? line.pop() : undefined
    const without = (kind: NotePart["kind"]) =>
      line
        .filter((part) => part.kind !== kind)
        .map(({ text }) => text)
        .join("")
    const before = without("added")
    const after = without("removed")
    const isChanged = line.some(({ kind }) => kind !== "same")
    const hasCards = embedsIn(before).length > 0 || embedsIn(after).length > 0

    if (isChanged && hasCards) {
      if (before) add("removed", before)
      if (before && after) add("same", "\n")
      if (after) add("added", after)
    } else {
      const start = shown.text.length
      for (const { kind, text } of line) add(kind, text)
      const [box] = TASK.exec(shown.text.slice(start)) ?? [""]
      const isTicked = shown.changes.some(
        ({ from, to }) => to > start && from < start + box.length
      )
      if (box && isTicked && before && after) {
        shown.changes.push({
          from: start,
          to: shown.text.length,
          kind: "added",
        })
      }
    }
    if (end) add(end.kind === "removed" ? "removed" : "same", "\n")
  }
  return shown
}
