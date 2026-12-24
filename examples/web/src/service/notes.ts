import * as Automerge from "@automerge/automerge"
import { updateText } from "@automerge/automerge-repo"
import { Power } from "zerno-core"
import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"

import { boardProgress, boardText, isBoard } from "./boards.js"
import type { ZernoChannel } from "./channels.js"
import type { ContentService } from "./contents.js"
import type { StorageService } from "./storage.js"

/** A text that the members of a channel write together */
export interface ZernoNote {
  title: string
  text: string
}

/** What the channel keeps about a note, the rest is in the note's history */
export interface ZernoNoteInfo {
  kind?: "board" /* ZernoBoard */
  author: string /* Account id */
  created: number /* ms */
  pinned?: boolean
  removed?: number /* ms */
}

/** A deleted note can be brought back for this long */
export const KEEP_REMOVED_MS = 30 * 24 * 60 * 60 * 1000

// When this device first saw a note deleted. The time in the channel is not
// enough: anyone who can write there could make every device erase at once
const SEEN_KEY = "zerno-web.deleted-notes"

/** Those that can still be brought back, the last deleted first */
export function removedNotes(
  notes: Record<AutomergeUrl, ZernoNoteInfo>
): AutomergeUrl[] {
  const removedAt = (url: AutomergeUrl) => notes[url].removed ?? 0
  const since = Date.now() - KEEP_REMOVED_MS
  return (Object.keys(notes) as AutomergeUrl[])
    .filter((url) => removedAt(url) > since)
    .sort((a, b) => removedAt(b) - removedAt(a))
}

export class NoteService {
  private readonly zerno: Zerno
  private readonly contents: ContentService
  private readonly stored: StorageService

  constructor(zerno: Zerno, contents: ContentService, stored: StorageService) {
    this.zerno = zerno
    this.contents = contents
    this.stored = stored
  }

  async create(args: {
    channel: DocHandle<ZernoChannel>
    author: string
    note?: ZernoNote
  }): Promise<AutomergeUrl> {
    const { group } = args.channel.fullDoc()
    const note = await this.zerno.documents.create<ZernoNote>(
      args.note ?? { title: "", text: "" },
      { group, power: Power.edit() }
    )
    await this.put({
      channel: args.channel,
      note: note.url,
      info: {
        ...(args.note && isBoard(args.note) && { kind: "board" }),
        author: args.author,
        created: Date.now(),
      },
    })
    return note.url
  }

  async pin(args: {
    channel: DocHandle<ZernoChannel>
    note: AutomergeUrl
    pinned: boolean
  }) {
    const shared = await this.contents.shared(args.channel)
    await shared.change((d) => {
      const info = d.notes[args.note]
      if (!info) return
      if (args.pinned) info.pinned = true
      else delete info.pinned
    })
  }

  /** Deletes the note for everyone, {@link bringBack} undoes it */
  async remove(args: { channel: DocHandle<ZernoChannel>; note: AutomergeUrl }) {
    const shared = await this.contents.shared(args.channel)
    await shared.change((d) => {
      const info = d.notes[args.note]
      if (info) info.removed = Date.now()
    })
  }

  async bringBack(args: {
    channel: DocHandle<ZernoChannel>
    note: AutomergeUrl
  }) {
    const shared = await this.contents.shared(args.channel)
    await shared.change((d) => {
      delete d.notes[args.note]?.removed
    })
  }

  /**
   * Erases from this device the notes that it has seen deleted for longer than
   * {@link KEEP_REMOVED_MS}. The channel remembers that they were deleted.
   */
  async eraseRemoved(channels: DocHandle<ZernoChannel>[]): Promise<void> {
    const seen: Record<string, number> = JSON.parse(
      localStorage.getItem(SEEN_KEY) ?? "{}"
    )
    for (const channel of channels) {
      const { notes } = await this.contents.read(channel)
      for (const [key, { removed }] of Object.entries(notes)) {
        const url = key as AutomergeUrl
        if (!removed) {
          delete seen[url]
          continue
        }
        seen[url] ??= Date.now()
        if (Date.now() - seen[url] < KEEP_REMOVED_MS) continue
        const { pieces } = await this.stored.measureDocument(url)
        if (pieces > 0) await this.zerno.documents.delete(url)
      }
    }
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen))
  }

  private async put(args: {
    channel: DocHandle<ZernoChannel>
    note: AutomergeUrl
    info: ZernoNoteInfo
  }) {
    const shared = await this.contents.shared(args.channel)
    await shared.change((d) => {
      d.notes[args.note] = args.info
    })
  }

  /** Writes an older version of the note as a new change */
  async restore(args: {
    note: DocHandle<ZernoNote>
    heads: Automerge.Heads
    author: string
  }): Promise<void> {
    const { title, text } = noteAt(args.note.fullDoc(), args.heads)
    await args.note.change(
      (d) => {
        updateText(d, ["title"], title)
        updateText(d, ["text"], text)
      },
      { message: args.author }
    )
  }
}

// MARK: What is in it

const TASK = /^\s*[-*+]\s+\[([ xX]*)\]\s/

/** What a note shows in a small place: how much is done, or how it begins */
export function noteSummary(note: ZernoNote): {
  done: number
  tasks: number
  start: string
} {
  if (isBoard(note)) return { ...boardProgress(note), start: "" }
  let done = 0
  let tasks = 0
  let start = ""
  for (const line of note.text.split("\n")) {
    const task = TASK.exec(line)
    if (task) {
      tasks++
      if (/x/i.test(task[1])) done++
    }
    // Without the marks of a heading, a list or a quote
    start ||= line.replace(/^\s*(#+|[-*+]|>|\d+\.)\s+/, "").trim()
  }
  return { done, tasks, start: start.slice(0, 200) }
}

/** All of it as plain text */
export function noteText(note: ZernoNote): string {
  const text = isBoard(note) ? boardText(note) : note.text
  return [note.title, text].filter((part) => part !== "").join("\n\n")
}

// MARK: History

type Note = Automerge.Doc<ZernoNote>

export interface NoteVersion {
  heads: Automerge.Heads
  author?: string /* Account id */
  time: number /* ms */
}

// Typing is written in pieces, which are one version until a pause
const PAUSE_MS = 10_000
const LONGEST_MS = 60_000

/** The message of a change is who made it, written by their client */
function authorOf(message: string | null): string | undefined {
  if (message && /^[0-9a-f]{64}$/.test(message)) return message
  return undefined
}

/** The versions of the note, oldest first */
export function noteVersions(note: Note): NoteVersion[] {
  const versions: NoteVersion[] = []
  const heads = new Set<string>()
  let started = 0
  for (const change of Automerge.getChangesMetaSince(note, [])) {
    for (const before of change.deps) heads.delete(before)
    heads.add(change.hash)
    if (change.deps.length === 0) {
      const first = Automerge.view(note, [...heads])
      if (!first.title && !first.text) continue
    }

    const version: NoteVersion = {
      heads: [...heads],
      author: authorOf(change.message),
      time: change.time * 1000,
    }
    const last = versions.at(-1)
    if (
      last &&
      last.author === version.author &&
      Math.abs(version.time - last.time) < PAUSE_MS &&
      version.time - started < LONGEST_MS
    ) {
      versions[versions.length - 1] = version
    } else {
      started = version.time
      versions.push(version)
    }
  }
  return versions
}

/** `undefined` until someone changes the note after it was created */
export function lastEdit(
  note: Note
): { author?: string; time: number } | undefined {
  let last: { author?: string; time: number } | undefined
  for (const head of Automerge.getHeads(note)) {
    const change = Automerge.inspectChange(note, head)
    if (!change || change.deps.length === 0) continue
    const time = change.time * 1000
    if (last && last.time >= time) continue
    last = { author: authorOf(change.message), time }
  }
  return last
}

// MARK: noteChanges

export interface NotePart {
  kind: "same" | "added" | "removed"
  text: string
}

export function noteAt(note: Note, heads: Automerge.Heads): ZernoNote {
  const { title, text } = Automerge.view(note, heads)
  return { title, text }
}

/** The field at `after`, with what was added and removed since `before` */
export function noteChanges(
  note: Note,
  field: keyof ZernoNote,
  before: Automerge.Heads | undefined,
  after: Automerge.Heads
): NotePart[] {
  if (!before) return [{ kind: "added", text: noteAt(note, after)[field] }]

  const old = noteAt(note, before)[field]
  const parts: NotePart[] = []
  let oldPosition = 0
  let position = 0
  for (const patch of Automerge.diff(note, before, after)) {
    if (patch.path[0] !== field) continue
    if (patch.action !== "splice" && patch.action !== "del") continue
    const start = patch.path[1] as number
    const kept = start - position
    parts.push({
      kind: "same",
      text: old.slice(oldPosition, oldPosition + kept),
    })
    oldPosition += kept
    position = start
    if (patch.action === "splice") {
      parts.push({ kind: "added", text: patch.value })
      position += patch.value.length
    } else {
      const end = oldPosition + (patch.length ?? 1)
      parts.push({ kind: "removed", text: old.slice(oldPosition, end) })
      oldPosition = end
    }
  }
  parts.push({ kind: "same", text: old.slice(oldPosition) })
  return parts.filter((part) => part.text !== "")
}
