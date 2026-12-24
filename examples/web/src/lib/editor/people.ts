import { StateEffect, type Extension, type Range } from "@codemirror/state"
import {
  Decoration,
  ViewPlugin,
  layer,
  type DecorationSet,
  type EditorView,
  type LayerMarker,
  type ViewUpdate,
} from "@codemirror/view"

import type { FreshWords } from "@/lib/live-text"

const FADE_MS = 1600
const NAME_WIDTH = 160
const NAME_HEIGHT = 20

/** Where someone else is in the text */
export interface EditorPerson {
  device: string
  name: string
  color: string
  start: number
  end: number
}

export interface EditorPeople {
  people: EditorPerson[]
  fresh: (FreshWords & { color?: string })[]
}

/** Shows the others and the words of theirs that have just come */
export const showPeople = StateEffect.define<EditorPeople>()

const faded = StateEffect.define<null>()

const plugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet = Decoration.none
    people: EditorPerson[] = []
    private shown: EditorPeople = { people: [], fresh: [] }
    private readonly came = new Map<number /* Fresh words */, number>()
    private timer?: ReturnType<typeof setTimeout>

    update({ docChanged, changes, transactions, view }: ViewUpdate) {
      if (docChanged) {
        const move = <T extends { start: number; end: number }>(range: T) => ({
          ...range,
          start: changes.mapPos(range.start),
          end: changes.mapPos(range.end),
        })
        this.decorations = this.decorations.map(changes)
        this.shown = {
          people: this.shown.people.map(move),
          fresh: this.shown.fresh.map(move),
        }
        this.people = this.shown.people
      }
      for (const { effects } of transactions) {
        for (const effect of effects) {
          if (effect.is(showPeople)) this.show(effect.value, view)
          if (effect.is(faded)) this.show(this.shown, view)
        }
      }
    }

    private show(shown: EditorPeople, view: EditorView) {
      this.shown = shown
      this.people = shown.people
      const found: Range<Decoration>[] = []
      for (const { start, end, color } of shown.people) {
        if (start >= end) continue
        const style = `background-color: ${color}40`
        found.push(Decoration.mark({ attributes: { style } }).range(start, end))
      }

      const now = performance.now()
      let isFading = false
      for (const { id, start, end, color } of shown.fresh) {
        const came = this.came.get(id) ?? now
        this.came.set(id, came)
        if (start >= end || now - came >= FADE_MS) continue
        isFading = true
        const attributes = {
          "data-fresh": String(id),
          style: `--fresh: ${color ?? "currentColor"}`,
        }
        found.push(
          Decoration.mark({ class: "note-fresh", attributes }).range(start, end)
        )
      }
      this.decorations = Decoration.set(found, true)

      clearTimeout(this.timer)
      if (!isFading) return
      // A line that is drawn again would fade in once more
      this.timer = setTimeout(
        () => view.dispatch({ effects: faded.of(null) }),
        FADE_MS
      )
    }

    destroy() {
      clearTimeout(this.timer)
    }
  },
  { decorations: (plugin) => plugin.decorations }
)

// MARK: Carets

/** Lies over the text, so it never gets in the way of a word being composed */
class Caret implements LayerMarker {
  private readonly person: EditorPerson
  private readonly left: number
  private readonly top: number
  private readonly height: number
  private readonly isNameLeft: boolean
  private readonly isNameHidden: boolean

  constructor(
    person: EditorPerson,
    place: { left: number; top: number; height: number },
    name: { isLeft: boolean; isHidden: boolean }
  ) {
    this.person = person
    this.left = place.left
    this.top = place.top
    this.height = place.height
    this.isNameLeft = name.isLeft
    this.isNameHidden = name.isHidden
  }

  eq(other: Caret) {
    return (
      this.isSame(other) &&
      other.left === this.left &&
      other.top === this.top &&
      other.height === this.height &&
      other.isNameLeft === this.isNameLeft &&
      other.isNameHidden === this.isNameHidden
    )
  }

  private isSame({ person }: Caret) {
    const { device, name, color } = this.person
    return (
      person.device === device && person.name === name && person.color === color
    )
  }

  draw() {
    const caret = document.createElement("div")
    caret.className = "note-caret"
    caret.dataset.caret = this.person.device
    caret.style.setProperty("--person", this.person.color)
    this.place(caret)
    caret.append(this.drawName())
    return caret
  }

  private drawName() {
    const name = document.createElement("span")
    name.dataset.name = ""
    name.textContent = this.person.name
    return name
  }

  private place(caret: HTMLElement) {
    caret.style.left = `${this.left}px`
    caret.style.top = `${this.top}px`
    caret.style.height = `${this.height}px`
    caret.classList.toggle("note-caret-name-left", this.isNameLeft)
    caret.classList.toggle("note-caret-name-hidden", this.isNameHidden)
  }

  update(caret: HTMLElement, before: Caret) {
    if (!this.isSame(before)) return false
    // Glides along the line it types in
    const isNewLine = before.top !== this.top
    caret.style.transition = isNewLine ? "none" : ""
    this.place(caret)
    // The name shows when they come to a line, not with every letter
    if (isNewLine) caret.firstElementChild!.replaceWith(this.drawName())
    return true
  }
}

/** Where the text is not drawn, as it is far outside of the screen */
function farAway(view: EditorView, position: number) {
  const { left } = view.contentDOM.getBoundingClientRect()
  const top = view.documentTop + view.lineBlockAt(position).top
  return { left, top, bottom: top + view.defaultLineHeight }
}

function carets(view: EditorView): Caret[] {
  const { scrollDOM, state } = view
  const box = scrollDOM.getBoundingClientRect()
  const mine = view.hasFocus && view.coordsAtPos(state.selection.main.head)
  const found: Caret[] = []
  for (const person of view.plugin(plugin)!.people) {
    const position = Math.min(person.end, state.doc.length)
    const { left, top, bottom } =
      view.coordsAtPos(position) ?? farAway(view, position)
    const place = { left: left - box.left, top: top - box.top }
    const isOverMine =
      !!mine && mine.top < top && mine.bottom > top - NAME_HEIGHT
    found.push(
      new Caret(
        person,
        { ...place, height: bottom - top },
        { isLeft: box.right - left < NAME_WIDTH, isHidden: isOverMine }
      )
    )
  }
  return found
}

export const editorPeople: Extension = [
  plugin,
  layer({
    above: true,
    class: "note-carets",
    markers: carets,
    update: ({ docChanged, selectionSet, focusChanged, transactions }) =>
      docChanged ||
      selectionSet ||
      focusChanged ||
      transactions.some(({ effects }) => effects.some((e) => e.is(showPeople))),
  }),
]
