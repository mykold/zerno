import * as Automerge from "@automerge/automerge"
import { findCaret, holdCaret, type Caret } from "zerno-react"

// A text in a document, with what people are typing laid over it. A change of
// the document is stored forever, so typing is written after a pause and shown
// to the others at once as an edit that is not in the document yet.

/** Puts `text` in place of what is between the carets */
export interface LiveEdit {
  from: Caret
  to: Caret
  text: string
  /** Written since: a document with these heads has it */
  until?: Automerge.Heads
  /** Typed into words that only a document with these heads has */
  after?: Automerge.Heads
  /** How much of the text is before the place where `typed` counts from */
  skip?: number
}

/** The edits of one device */
export interface LiveEdits {
  device: string
  edits: LiveEdit[]
}

/** A place in the document, or in what its device is typing */
export type LivePlace = Caret | { typed: number }

/** A part of what is shown, from the document or typed by `device` */
interface LivePart {
  device?: string
  text: string
  start: number /* in the shown text */
  from: number /* in the document */
  to: number /* in the document */
  skip?: number
}

export interface LiveView<T> {
  doc: Automerge.Doc<T>
  field: keyof T & string
  text: string
  parts: LivePart[]
}

// MARK: viewLiveText

/** Whether the document has it already, or not yet the words it is typed into */
function isHidden<T>(doc: Automerge.Doc<T>, { until, after }: LiveEdit) {
  if (until && Automerge.hasHeads(doc, until)) return true
  return !!after && !Automerge.hasHeads(doc, after)
}

export function viewLiveText<T>(
  doc: Automerge.Doc<T>,
  field: keyof T & string,
  everyone: LiveEdits[]
): LiveView<T> {
  const written = doc[field] as string
  const edits: Omit<LivePart, "start">[] = []
  for (const { device, edits: theirs } of everyone) {
    for (const edit of theirs) {
      try {
        if (isHidden(doc, edit)) continue
        edits.push({
          device,
          text: edit.text,
          skip: edit.skip,
          from: findCaret(doc, [field], edit.from),
          to: findCaret(doc, [field], edit.to),
        })
      } catch {
        // It came before the words it is next to
      }
    }
  }
  // The same order for everyone when two people type in one place
  edits.sort((a, b) => a.from - b.from || (a.device! < b.device! ? -1 : 1))

  const parts: LivePart[] = []
  let text = ""
  let position = 0
  const add = (part: Omit<LivePart, "start">) => {
    parts.push({ ...part, start: text.length })
    text += part.text
    position = part.to
  }
  for (const edit of edits) {
    const from = Math.max(edit.from, position)
    add({ text: written.slice(position, from), from: position, to: from })
    add({ ...edit, from, to: Math.max(edit.to, from) })
  }
  add({ text: written.slice(position), from: position, to: written.length })
  return { doc, field, text, parts }
}

// MARK: Places

function partOf<T>(view: LiveView<T>, device: string): LivePart | undefined {
  return view.parts.findLast((part) => part.device === device)
}

/** `undefined` inside of what someone else is typing */
export function placeAt<T>(
  view: LiveView<T>,
  position: number,
  device: string
): LivePlace | undefined {
  for (const part of view.parts) {
    const offset = position - part.start
    if (offset > part.text.length) continue
    if (part.device === device) return { typed: offset }
    if (part.device) continue
    return holdCaret(view.doc, [view.field], part.from + offset)
  }
  return undefined
}

/** `undefined` when it is next to words that have not come yet */
export function findPlace<T>(
  view: LiveView<T>,
  place: LivePlace,
  device: string
): number | undefined {
  const typed = partOf(view, device)
  if (place && "typed" in place) {
    if (!typed) return undefined
    const offset = (typed.skip ?? 0) + place.typed
    return typed.start + Math.min(offset, typed.text.length)
  }
  let position: number
  try {
    position = findCaret(view.doc, [view.field], place)
  } catch {
    // Just written by them, so it is still shown as typed
    return typed && typed.start + typed.text.length
  }
  for (const part of view.parts) {
    if (part.device) continue
    if (position <= part.to) {
      return part.start + Math.max(0, position - part.from)
    }
  }
  return undefined
}

/** Where `position` is after `before` became `after`, which differ in one place */
export function shiftPosition(
  position: number,
  before: string,
  after: string
): number {
  let same = 0
  while (same < position && before[same] === after[same]) same++
  if (same === position) return position
  return Math.max(same, position + after.length - before.length)
}

// MARK: typeInto

/** The document's position for one in the shown text */
function written<T>(view: LiveView<T>, position: number): number {
  for (const part of view.parts) {
    if (position > part.start + part.text.length) continue
    if (!part.device) return part.from + position - part.start
    if (position > part.start) return part.to
  }
  return view.parts.at(-1)!.to
}

/** Puts `text` in place of a part of the shown text */
export interface TextChange {
  from: number
  to: number
  text: string
}

/** The one change that makes `before` into `after` */
export function findChange(before: string, after: string): TextChange {
  const [from, end] = findAdded(before, after)
  return {
    from,
    to: end + before.length - after.length,
    text: after.slice(from, end),
  }
}

/**
 * The edit of `device` after it changed the shown text. `undefined` when that is
 * away from the current one, which has to be written first.
 */
export function typeInto<T>(
  view: LiveView<T>,
  { from: start, to: end, text: typed }: TextChange,
  device: string,
  current: LiveEdit | undefined
): LiveEdit | undefined {
  const hold = (position: number) =>
    holdCaret(view.doc, [view.field], written(view, position))
  const mine = partOf(view, device)
  if (!current || !mine) {
    return { from: hold(start), to: hold(end), text: typed }
  }

  const mineEnd = mine.start + mine.text.length
  if (end < mine.start || start > mineEnd) return undefined
  return {
    from: start < mine.start ? hold(start) : current.from,
    to: end > mineEnd ? hold(end) : current.to,
    text:
      mine.text.slice(0, Math.max(0, start - mine.start)) +
      typed +
      mine.text.slice(Math.max(0, end - mine.start)),
  }
}

// MARK: toShare

/**
 * The edits to send. What was just written comes to the others later than this,
 * so until then they see it as typed, together with what was added to it.
 */
export function toShare<T>(
  doc: Automerge.Doc<T>,
  field: keyof T & string,
  written: LiveEdit | undefined,
  edit: LiveEdit | undefined
): LiveEdit[] {
  if (!written) return edit ? [edit] : []
  if (!edit) return [written]

  const start = findCaret(doc, [field], written.from)
  const from = findCaret(doc, [field], edit.from) - start
  const to = findCaret(doc, [field], edit.to) - start
  if (from < 0 || to > written.text.length) return [written, edit]

  const text = written.text.slice(0, from) + edit.text + written.text.slice(to)
  return [
    { ...written, text, skip: from },
    { ...edit, after: written.until },
  ]
}

// MARK: freshWords

/** Words of someone else that have just come */
export interface FreshWords {
  id: number
  device?: string
  start: number
  end: number
}

// Older ones have long faded in
const MOST_FRESH = 60

/** What `before` became `after`, the first and the last letter that differ */
function findAdded(before: string, after: string): [number, number] {
  const most = Math.min(before.length, after.length)
  let start = 0
  while (start < most && before[start] === after[start]) start++
  let tail = 0
  while (tail < most - start && before.at(-1 - tail) === after.at(-1 - tail)) {
    tail++
  }
  return [start, after.length - tail]
}

/** Written since `before` without being shown as typed, like after being offline */
function writtenUnseen<T>(before: LiveView<T>, after: LiveView<T>) {
  const written: { from: number; to: number }[] = []
  if (before.doc === after.doc) return written
  const patches = Automerge.diff(
    after.doc,
    Automerge.getHeads(before.doc),
    Automerge.getHeads(after.doc)
  )
  for (const patch of patches) {
    if (patch.action !== "splice" || patch.path[0] !== after.field) continue
    const { value } = patch
    if (before.parts.some((p) => p.device && p.text.includes(value))) continue
    const from = patch.path[1] as number
    written.push({ from, to: from + value.length })
  }
  return written
}

/** The fresh words in `after`, with those of `before` where they are now */
export function freshWords<T>(
  before: LiveView<T>,
  after: LiveView<T>,
  fresh: FreshWords[],
  mine: string /* Device */
): FreshWords[] {
  if (before.text === after.text) return fresh
  const next: FreshWords[] = []
  for (const words of fresh.slice(-MOST_FRESH)) {
    const start = shiftPosition(words.start, before.text, after.text)
    const end = shiftPosition(words.end, before.text, after.text)
    if (start < end) next.push({ ...words, start, end })
  }

  let id = (fresh.at(-1)?.id ?? 0) + 1
  const add = (start: number, end: number, device?: string) => {
    if (start < end) next.push({ id: id++, device, start, end })
  }
  for (const part of after.parts) {
    if (!part.device || part.device === mine) continue
    const was = partOf(before, part.device)?.text ?? ""
    const [start, end] = findAdded(was, part.text)
    add(part.start + start, part.start + end, part.device)
  }

  for (const { from, to } of writtenUnseen(before, after)) {
    for (const part of after.parts) {
      if (part.device) continue
      const start = Math.max(from, part.from)
      const end = Math.min(to, part.to)
      add(part.start + start - part.from, part.start + end - part.from)
    }
  }
  return next
}
