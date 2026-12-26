import * as Automerge from "@automerge/automerge"
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing"
import type { DocHandle } from "zerno-core"

import { findChange, shiftPosition } from "../lib/live-text.js"
import type { ZernoNote } from "./notes.js"

/**
 * Tasks in columns, a kind of note. Its `text` stays empty: a build from before
 * there were boards shows it as a note
 */
export interface ZernoBoard extends ZernoNote {
  columns: Record<string /* Column id */, ZernoColumn>
  cards: Record<string /* Card id */, ZernoCard>
}

export interface ZernoColumn {
  name: string
  order: string
}

export interface ZernoCard {
  title: string
  text: string
  // Always written as a whole: two people who move a card at once agree on
  // where it is
  place: { column: string /* Column id */; order: string }
  author: string /* Account id */
  created: number /* ms */
  who?: string /* Account id, does it */
}

export type BoardTextPath =
  | ["title"]
  | ["columns", string /* Column id */, "name"]
  | ["cards", string /* Card id */, "title" | "text"]

// MARK: What is in it

export interface BoardCard extends ZernoCard {
  id: string
}

export interface BoardColumn extends ZernoColumn {
  id: string
  cards: BoardCard[]
}

export function isBoard(note: ZernoNote): note is ZernoBoard {
  return "columns" in note
}

export function newBoard(): ZernoBoard {
  const columns: ZernoBoard["columns"] = {}
  const names = ["To do", "Doing", "Done"]
  const keys = generateNKeysBetween(null, null, names.length)
  for (const [i, name] of names.entries()) {
    columns[crypto.randomUUID()] = { name, order: keys[i] }
  }
  return { title: "", text: "", columns, cards: {} }
}

/** Two people can give the same key */
function compareKeys(a: string, b: string, idA: string, idB: string): number {
  if (a === b) return idA < idB ? -1 : 1
  return a < b ? -1 : 1
}

/** The columns in their order, with their cards */
export function boardColumns(board: ZernoBoard): BoardColumn[] {
  const columns: BoardColumn[] = []
  for (const [id, column] of Object.entries(board.columns)) {
    columns.push({ ...column, id, cards: [] })
  }
  columns.sort((a, b) => compareKeys(a.order, b.order, a.id, b.id))

  const byId = new Map(columns.map((column) => [column.id, column]))
  for (const [id, card] of Object.entries(board.cards)) {
    // Someone can delete a column while another person puts a card there
    const column = byId.get(card.place.column) ?? columns[0]
    column.cards.push({ ...card, id })
  }
  for (const { cards } of columns) {
    cards.sort((a, b) => compareKeys(a.place.order, b.place.order, a.id, b.id))
  }
  return columns
}

/** What is in the last column is done */
export function boardProgress(board: ZernoBoard): {
  done: number
  tasks: number
} {
  const done = boardColumns(board).at(-1)!.cards.length
  return { done, tasks: Object.keys(board.cards).length }
}

export function boardText(board: ZernoBoard): string {
  const parts: string[] = []
  for (const { name, cards } of boardColumns(board)) {
    const lines = [name]
    for (const { title, text } of cards) {
      lines.push(`- ${title}`)
      if (text) lines.push(text.replace(/^/gm, "  "))
    }
    parts.push(lines.join("\n"))
  }
  return parts.join("\n\n")
}

// MARK: BoardService

interface BoardChange {
  board: DocHandle<ZernoBoard>
  author: string /* Account id, stored with the change */
}

export class BoardService {
  private async change(
    { board, author }: BoardChange,
    edit: (d: ZernoBoard) => void
  ): Promise<void> {
    await board.change(edit, { message: author })
  }

  /** Writes what someone made of `before`, next to what others wrote since */
  async write(
    args: BoardChange & { path: BoardTextPath; before: string; after: string }
  ): Promise<void> {
    const { path, before, after } = args
    const { from, to, text } = findChange(before, after)
    await this.change(args, (d) => {
      let now: string | undefined
      if (path[0] === "title") now = d.title
      if (path[0] === "columns") now = d.columns[path[1]]?.name
      if (path[0] === "cards") now = d.cards[path[1]]?.[path[2]]
      if (now === undefined) return
      const start = shiftPosition(from, before, now)
      const end = Math.max(start, shiftPosition(to, before, now))
      Automerge.splice(d, path, start, end - start, text)
    })
  }

  /** Adds the card at the end of the column and returns its id */
  async addCard(
    args: BoardChange & { columnId: string; title: string }
  ): Promise<string> {
    const { columnId, title, author } = args
    const cards = this.cardsIn(args.board, columnId)
    const id = crypto.randomUUID()
    await this.change(args, (d) => {
      const last = cards.at(-1)?.place.order ?? null
      const order = generateKeyBetween(last, null)
      const place = { column: columnId, order }
      d.cards[id] = { title, text: "", place, author, created: Date.now() }
    })
    return id
  }

  /** Moves the card to the place `index` of the column */
  async moveCard(
    args: BoardChange & { cardId: string; columnId: string; index: number }
  ): Promise<void> {
    const { cardId, columnId } = args
    const cards = this.cardsIn(args.board, columnId)
    const ids: string[] = []
    const keys: string[] = []
    for (const { id, place } of cards) {
      if (id === cardId) continue
      ids.push(id)
      keys.push(place.order)
    }

    const index = Math.min(args.index, keys.length)
    if (cards[index]?.id === cardId) return
    const from = keys[index - 1] ?? null
    const to = keys[index] ?? null
    await this.change(args, (d) => {
      if (!d.cards[cardId]) return
      if (!from || !to || from < to) {
        const order = generateKeyBetween(from, to)
        d.cards[cardId].place = { column: columnId, order }
        return
      }
      // Both neighbours have the same key
      const all = ids.toSpliced(index, 0, cardId)
      const fresh = generateNKeysBetween(null, null, all.length)
      for (const [i, id] of all.entries()) {
        if (d.cards[id]) {
          d.cards[id].place = { column: columnId, order: fresh[i] }
        }
      }
    })
  }

  private cardsIn(board: DocHandle<ZernoBoard>, columnId: string): BoardCard[] {
    const columns = boardColumns(board.fullDoc())
    return columns.find(({ id }) => id === columnId)?.cards ?? []
  }

  /** Who does it, nobody without `who` */
  async assign(
    args: BoardChange & { cardId: string; who: string | undefined }
  ): Promise<void> {
    await this.change(args, (d) => {
      const card = d.cards[args.cardId]
      if (!card) return
      if (args.who) card.who = args.who
      else delete card.who
    })
  }

  async removeCard(args: BoardChange & { cardId: string }): Promise<void> {
    await this.change(args, (d) => delete d.cards[args.cardId])
  }

  /** Puts back a card that was removed */
  async bringBackCard(args: BoardChange & { card: BoardCard }): Promise<void> {
    const { id, ...card } = args.card
    await this.change(args, (d) => (d.cards[id] = structuredClone(card)))
  }

  /** Before the last column, which has what is done */
  async addColumn(args: BoardChange & { name: string }): Promise<void> {
    const columns = boardColumns(args.board.fullDoc())
    const from = columns.at(-2)?.order ?? null
    const to = columns.at(-1)!.order
    await this.change(args, (d) => {
      const order = generateKeyBetween(from, from === to ? null : to)
      d.columns[crypto.randomUUID()] = { name: args.name, order }
    })
  }

  /** Swaps the column with the next one, or the one before it */
  async moveColumn(
    args: BoardChange & { columnId: string; by: 1 | -1 }
  ): Promise<void> {
    const ids = boardColumns(args.board.fullDoc()).map(({ id }) => id)
    const index = ids.indexOf(args.columnId)
    const other = ids[index + args.by]
    if (!other) return
    ids[index] = other
    ids[index + args.by] = args.columnId
    const keys = generateNKeysBetween(null, null, ids.length)
    await this.change(args, (d) => {
      for (const [i, id] of ids.entries()) {
        if (d.columns[id]) d.columns[id].order = keys[i]
      }
    })
  }

  /** Only an empty one, so no card is lost */
  async removeColumn(args: BoardChange & { columnId: string }): Promise<void> {
    if (this.cardsIn(args.board, args.columnId).length > 0) {
      throw new Error("Move its cards to another column first")
    }
    await this.change(args, (d) => {
      if (Object.keys(d.columns).length > 1) delete d.columns[args.columnId]
    })
  }
}
