import { updateText } from "@automerge/automerge-repo"
import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"

import type { ZernoChannel } from "./channels.js"
import type { ContentService } from "./contents.js"
import type { ZernoFile } from "./files.js"
import type { ZernoNote, ZernoNoteInfo } from "./notes.js"

/**
 * Something that is going to happen, a kind of note. Its `text` is where: a
 * build from before there were events shows it as a note
 */
export interface ZernoEvent extends ZernoNote {
  answers: Record<string /* Account id */, ZernoAnswer>
  photo?: ZernoFile
}

export type ZernoAnswer = "going" | "maybe" | "no"

/**
 * Always written as a whole. With a time it is the same moment for everyone,
 * without one the same day wherever they are
 */
export type ZernoWhen =
  { at: number /* ms */ } | { day: string /* 2027-01-09 */ }

export interface EventDetails {
  title: string
  place: string
  when: ZernoWhen
  photo?: ZernoFile
}

export function isEvent(note: ZernoNote): note is ZernoEvent {
  return "answers" in note
}

export function newEvent({ title, place, photo }: EventDetails): ZernoEvent {
  const event: ZernoEvent = { title, text: place, answers: {} }
  if (photo) event.photo = photo
  return event
}

// MARK: When

/** Its start, or the start of its day here */
export function startOf(when: ZernoWhen): Date {
  if ("at" in when) return new Date(when.at)
  return new Date(`${when.day}T00:00`)
}

/** The day of `date` here, as `ZernoWhen` has it */
export function dayOf(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  const month = pad(date.getMonth() + 1)
  return `${date.getFullYear()}-${month}-${pad(date.getDate())}`
}

/** Nobody says how long an event takes, so it is over with its day */
export function isOver(when: ZernoWhen): boolean {
  const end = startOf(when)
  end.setHours(24, 0, 0, 0)
  return end.getTime() <= Date.now()
}

export interface ComingEvent {
  eventUrl: AutomergeUrl
  when: ZernoWhen
}

/** Those that are not over, the next one first */
export function comingEvents(
  notes: Record<AutomergeUrl, ZernoNoteInfo>
): ComingEvent[] {
  const events: ComingEvent[] = []
  for (const [url, { when, removed }] of Object.entries(notes)) {
    if (!when || removed || isOver(when)) continue
    events.push({ eventUrl: url as AutomergeUrl, when })
  }
  const start = ({ when }: ComingEvent) => startOf(when).getTime()
  return events.sort((a, b) => start(a) - start(b))
}

// MARK: EventService

export class EventService {
  private readonly zerno: Zerno
  private readonly contents: ContentService

  constructor(zerno: Zerno, contents: ContentService) {
    this.zerno = zerno
    this.contents = contents
  }

  async edit(args: {
    channel: DocHandle<ZernoChannel>
    eventUrl: AutomergeUrl
    author: string
    details: EventDetails
  }): Promise<void> {
    const { title, place, when, photo } = args.details
    const event = await this.zerno.documents.find<ZernoEvent>(args.eventUrl)
    await event.change(
      (d) => {
        updateText(d, ["title"], title)
        updateText(d, ["text"], place)
        // The same one comes from this document, which refuses to take it back
        if (photo?.id === d.photo?.id) return
        if (photo) d.photo = photo
        else delete d.photo
      },
      { message: args.author }
    )
    const shared = await this.contents.shared(args.channel)
    await shared.change((d) => {
      const info = d.notes[args.eventUrl]
      if (info) info.when = when
    })
  }

  /** Answers for `account`, the same answer again takes it back */
  async answer(args: {
    event: DocHandle<ZernoEvent>
    account: string
    answer: ZernoAnswer
  }): Promise<void> {
    const { account, answer } = args
    await args.event.change(
      (d) => {
        if (d.answers[account] === answer) delete d.answers[account]
        else d.answers[account] = answer
      },
      { message: account }
    )
  }
}
