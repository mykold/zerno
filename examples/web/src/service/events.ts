import { updateText } from "@automerge/automerge-repo"
import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"

import type { ZernoChannel } from "./channels.js"
import type { ContentService } from "./contents.js"
import type { ZernoNote, ZernoNoteInfo } from "./notes.js"

/**
 * Something that is going to happen, a kind of note. Its `text` is where: a
 * build from before there were events shows it as a note
 */
export interface ZernoEvent extends ZernoNote {
  answers: Record<string /* Account id */, ZernoAnswer>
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
}

export function isEvent(note: ZernoNote): note is ZernoEvent {
  return "answers" in note
}

export function newEvent({ title, place }: EventDetails): ZernoEvent {
  return { title, text: place, answers: {} }
}

// MARK: When

/** Its start, or the start of its day here */
export function startOf(when: ZernoWhen): Date {
  if ("at" in when) return new Date(when.at)
  return new Date(`${when.day}T00:00`)
}

/** Nobody says how long an event takes, so it is over with its day */
export function isOver(when: ZernoWhen): boolean {
  const end = startOf(when)
  end.setHours(24, 0, 0, 0)
  return end.getTime() <= Date.now()
}

/** The one that comes next, of those that are not over */
export function nextEvent(
  notes: Record<AutomergeUrl, ZernoNoteInfo>
): { eventUrl: AutomergeUrl; when: ZernoWhen } | undefined {
  let next: { eventUrl: AutomergeUrl; when: ZernoWhen } | undefined
  for (const [url, { when, removed }] of Object.entries(notes)) {
    if (!when || removed || isOver(when)) continue
    if (next && startOf(next.when) <= startOf(when)) continue
    next = { eventUrl: url as AutomergeUrl, when }
  }
  return next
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
    const { title, place, when } = args.details
    const event = await this.zerno.documents.find<ZernoEvent>(args.eventUrl)
    await event.change(
      (d) => {
        updateText(d, ["title"], title)
        updateText(d, ["text"], place)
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
