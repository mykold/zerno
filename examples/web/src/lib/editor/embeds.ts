import { isolateHistory } from "@codemirror/commands"
import { syntaxTree } from "@codemirror/language"
import {
  EditorSelection,
  EditorState,
  Prec,
  type ChangeSpec,
  type Extension,
  type Line,
  type Range,
  type Text,
} from "@codemirror/state"
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  keymap,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view"

import { embedsIn, type EmbedPlace, type NoteEmbed } from "@/lib/note-embeds"

export interface ShownEmbed {
  embed: NoteEmbed
  /** Two photos in one line stand side by side */
  isHalf: boolean
}

/** Draws a card into `element`, `undefined` when it is gone */
export type ShowEmbed = (
  element: HTMLElement,
  shown: ShownEmbed | undefined
) => void

/** The cards that are there instead of the line */
export function embedsOf(state: EditorState, line: Line): EmbedPlace[] {
  const places = embedsIn(line.text)
  if (places.length === 0) return places
  let node = syntaxTree(state).resolveInner(line.from, 1)
  while (node.parent) {
    if (node.name === "FencedCode") return []
    node = node.parent
  }
  return places
}

export function isEmbed(state: EditorState, line: Line): boolean {
  return embedsOf(state, line).length > 0
}

// MARK: Cards

class Embed extends WidgetType {
  private readonly text: string
  private readonly shown: ShownEmbed
  private readonly show: ShowEmbed

  constructor(text: string, shown: ShownEmbed, show: ShowEmbed) {
    super()
    this.text = text
    this.shown = shown
    this.show = show
  }

  eq(other: Embed) {
    return other.text === this.text && other.shown.isHalf === this.shown.isHalf
  }

  toDOM() {
    const element = document.createElement("span")
    element.className = "note-embed"
    if (this.shown.isHalf) element.classList.add("note-embed-half")
    this.show(element, this.shown)
    return element
  }

  destroy(element: HTMLElement) {
    this.show(element, undefined)
  }
}

const PICKED = Decoration.line({ class: "note-embed-picked" })

function drawCards(view: EditorView, show: ShowEmbed) {
  const { state } = view
  const selected = state.selection.main
  const cards: Range<Decoration>[] = []
  const lines: Range<Decoration>[] = []
  for (const range of view.visibleRanges) {
    let line = state.doc.lineAt(range.from)
    while (true) {
      const places = embedsOf(state, line)
      for (const { from, to, embed } of places) {
        const shown = { embed, isHalf: places.length > 1 }
        const widget = new Embed(line.text.slice(from, to), shown, show)
        const card = Decoration.replace({ widget })
        cards.push(card.range(line.from + from, line.from + to))
      }
      if (places.length > 0) {
        const isPicked =
          view.hasFocus && selected.from <= line.to && selected.to >= line.from
        if (isPicked) lines.push(PICKED.range(line.from))
      }
      if (line.to >= range.to) break
      line = state.doc.line(line.number + 1)
    }
  }
  return { cards: Decoration.set(cards), lines: Decoration.set(lines) }
}

function embedCards(show: ShowEmbed): Extension {
  const plugin = ViewPlugin.fromClass(
    class {
      cards: DecorationSet
      lines: DecorationSet

      constructor(view: EditorView) {
        const { cards, lines } = drawCards(view, show)
        this.cards = cards
        this.lines = lines
      }

      update(update: ViewUpdate) {
        const isParsed =
          syntaxTree(update.startState) !== syntaxTree(update.state)
        if (
          !isParsed &&
          !update.docChanged &&
          !update.selectionSet &&
          !update.viewportChanged &&
          !update.focusChanged
        ) {
          return
        }
        // A word that is being composed is lost when what is around it changes
        if (update.view.composing) {
          this.cards = this.cards.map(update.changes)
          this.lines = this.lines.map(update.changes)
          return
        }
        const { cards, lines } = drawCards(update.view, show)
        this.cards = cards
        this.lines = lines
      }

      /** Once the word next to a card is there, it goes to its own line */
      separate(view: EditorView) {
        const cards: CardRange[] = []
        this.cards.between(0, view.state.doc.length, (from, to) => {
          cards.push({ from, to })
        })
        const breaks = breaksAround(view.state.doc, cards)
        if (breaks.length === 0) return
        view.dispatch({ changes: breaks, userEvent: "input" })
      }
    },
    {
      eventHandlers: {
        compositionend(_, view) {
          // The editor reads the last letters after this
          setTimeout(() => {
            if (!view.composing) this.separate(view)
          })
        },
      },
      provide: (plugin) => [
        EditorView.decorations.of(
          (view) => view.plugin(plugin)?.cards ?? Decoration.none
        ),
        EditorView.decorations.of(
          (view) => view.plugin(plugin)?.lines ?? Decoration.none
        ),
        // The caret goes over a card as over one letter
        EditorView.atomicRanges.of(
          (view) => view.plugin(plugin)?.cards ?? Decoration.none
        ),
      ],
    }
  )
  return plugin
}

// MARK: Typing next to a card

interface CardRange {
  from: number
  to: number
}

/** Where new lines have to be, so that each card is without other text */
function breaksAround(doc: Text, cards: CardRange[]): ChangeSpec[] {
  const breaks = new Set<number>()
  let previous: CardRange | undefined
  for (const card of cards) {
    const line = doc.lineAt(card.from)
    if (embedsIn(line.text).length > 0) continue
    if (previous && previous.to < line.from) previous = undefined
    const start = previous?.to ?? line.from
    if (doc.sliceString(start, card.from).trim()) {
      if (previous) breaks.add(previous.to)
      breaks.add(card.from)
    }
    const next = cards.find(({ from }) => from >= card.to && from <= line.to)
    if (!next && doc.sliceString(card.to, line.to).trim()) breaks.add(card.to)
    previous = card
  }
  return [...breaks].map((from) => ({ from, insert: "\n" }))
}

/** What is typed next to a card goes to a line of its own, or it is a link */
const keepApart = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged) return tr
  if (tr.isUserEvent("input.type.compose")) return tr
  if (!tr.isUserEvent("input") && !tr.isUserEvent("delete")) return tr
  const { startState, changes, newDoc } = tr
  const cards = new Map<number, CardRange>()
  changes.iterChangedRanges((fromA, toA) => {
    for (const position of [fromA, toA]) {
      const line = startState.doc.lineAt(position)
      for (const place of embedsOf(startState, line)) {
        const from = changes.mapPos(line.from + place.from, 1)
        const to = changes.mapPos(line.from + place.to, -1)
        const text = line.text.slice(place.from, place.to)
        if (newDoc.sliceString(from, to) === text) cards.set(from, { from, to })
      }
    }
  })
  const sorted = [...cards.values()].sort((a, b) => a.from - b.from)
  const breaks = breaksAround(newDoc, sorted)
  if (breaks.length === 0) return tr
  return [tr, { changes: breaks, sequential: true }]
})

/** Takes away the card that is right before or right after the caret */
function deleteCard(view: EditorView, isForward: boolean): boolean {
  const { state } = view
  const { head, empty } = state.selection.main
  if (state.readOnly || !empty) return false
  const { doc } = state
  const line = doc.lineAt(head)
  if (isForward) {
    if (head < line.to || line.number === doc.lines) return false
    const next = doc.line(line.number + 1)
    const [first, second] = embedsOf(state, next)
    if (isEmbed(state, line) || !first) return false
    // The second photo of a line stays
    const from = second ? next.from : line.to
    view.dispatch({
      changes: { from, to: next.from + (second?.from ?? first.to) },
      userEvent: "delete.forward",
    })
    return true
  }
  if (head > line.from || line.number === 1) return false
  const previous = doc.line(line.number - 1)
  const last = embedsOf(state, previous).at(-1)
  if (!last) return false
  view.dispatch({
    changes: { from: previous.from + last.from, to: line.from },
    userEvent: "delete.backward",
  })
  return true
}

function openCard(
  { state }: EditorView,
  onOpen: (href: string) => void
): boolean {
  const line = state.doc.lineAt(state.selection.main.head)
  const [place] = embedsOf(state, line)
  if (!place || !("note" in place.embed)) return false
  onOpen(line.text)
  return true
}

// MARK: insertEmbed

const SLASH = /(?:^|\s)\/([^\s/]*)$/

// A list item or a quote that has nothing in it yet
const EMPTY = /^\s*(([-*+]|\d+[.)]|>)\s*)?(\[[ xX]*\]\s*)?$/

/** Takes away the `/` that is being typed */
export function removeSlash(view: EditorView): void {
  const { doc, selection } = view.state
  const { head } = selection.main
  const line = doc.lineAt(head)
  const typed = SLASH.exec(line.text.slice(0, head - line.from))
  if (!typed) return
  const from = head - typed[1].length - 1
  view.dispatch({ changes: { from, to: head }, userEvent: "delete" })
}

/** Puts lines with cards after the line of the caret, or in it when empty */
export function insertEmbeds(view: EditorView, cards: string[]): void {
  const { doc, selection } = view.state
  const line = doc.lineAt(selection.main.head)
  let insert = cards.join("\n")
  if (!EMPTY.test(line.text)) insert = `${line.text.trimEnd()}\n${insert}`
  const caret = line.from + insert.length + 1
  // There is always a line to go on writing in
  const next = line.number < doc.lines && doc.line(line.number + 1)
  if (!next || isEmbed(view.state, next)) insert += "\n"

  view.dispatch({
    changes: { from: line.from, to: line.to, insert },
    selection: EditorSelection.cursor(caret),
    userEvent: "input.complete",
    annotations: isolateHistory.of("full"),
    scrollIntoView: true,
  })
}

const isPhotoText = (text: string) => text.startsWith("![")

/** Photos stand two in a line, also with one that is alone before the caret */
export function insertFiles(view: EditorView, files: string[]): void {
  const photos = files.filter(isPhotoText)
  const others = files.filter((text) => !isPhotoText(text))
  const { doc, selection } = view.state
  const line = doc.lineAt(selection.main.head)
  let alone = line
  if (!line.text.trim() && line.number > 1) alone = doc.line(line.number - 1)
  const places = embedsOf(view.state, alone)
  if (photos.length > 0 && places.length === 1 && isPhotoText(alone.text)) {
    view.dispatch({
      changes: { from: alone.to, insert: ` ${photos.shift()}` },
      userEvent: "input.complete",
      annotations: isolateHistory.of("full"),
    })
  }
  const cards: string[] = []
  for (let i = 0; i < photos.length; i += 2) {
    cards.push(photos.slice(i, i + 2).join(" "))
  }
  cards.push(...others)
  if (cards.length > 0) insertEmbeds(view, cards)
}

// MARK: Slash

/** What is typed after a `/`, to find what to insert */
export interface Slash {
  view: EditorView
  /** Where the `/` is */
  from: number
  query: string
}

/** Tells about the `/` before the caret while it is being typed */
export function slashTyping(
  onSlash: (slash: Slash | undefined) => void
): Extension {
  let last: Slash | undefined
  return EditorView.updateListener.of((update) => {
    if (!update.docChanged && !update.selectionSet) return
    const { state, transactions } = update
    const isTyped = transactions.some((tr) => tr.isUserEvent("input.type"))
    const { head, empty } = state.selection.main
    const line = state.doc.lineAt(head)
    const match = SLASH.exec(line.text.slice(0, head - line.from))
    let slash: Slash | undefined
    if (match && empty) {
      const query = match[1]
      slash = { view: update.view, from: head - query.length - 1, query }
    }
    // Moving the caret to a `/` does not open anything
    if (!last && !isTyped) slash = undefined
    if (!last && !slash) return
    last = slash
    onSlash(slash)
  })
}

// MARK: embeds

export function embeds(
  show: ShowEmbed,
  onOpen: (href: string) => void
): Extension {
  return [
    embedCards(show),
    keepApart,
    Prec.highest(
      keymap.of([
        { key: "Backspace", run: (view) => deleteCard(view, false) },
        { key: "Delete", run: (view) => deleteCard(view, true) },
        { key: "Mod-Enter", run: (view) => openCard(view, onOpen) },
      ])
    ),
  ]
}
