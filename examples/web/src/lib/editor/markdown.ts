import {
  commonmarkLanguage,
  deleteMarkupBackward,
  insertNewlineContinueMarkupCommand,
  markdown,
} from "@codemirror/lang-markdown"
import { syntaxTree } from "@codemirror/language"
import {
  EditorSelection,
  Prec,
  type EditorState,
  type Extension,
  type Range,
  type StateCommand,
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
import {
  Autolink,
  Strikethrough,
  type BlockContext,
  type LeafBlock,
  type MarkdownConfig,
} from "@lezer/markdown"

import { isEmbed } from "@/lib/editor/embeds"
import { emoji } from "@/lib/editor/emoji"

// The text stays Markdown. It is shown the way it looks, and the marks appear
// where the caret is.

// MARK: Tasks

// Two people who tick a box at once both put an `x` in it
const TASK = /^\[([ xX]*)\][ \t]/

const Tasks: MarkdownConfig = {
  defineNodes: [{ name: "Task", block: true }, { name: "TaskMarker" }],
  parseBlock: [
    {
      name: "TaskList",
      leaf(cx: BlockContext, leaf: LeafBlock) {
        const isTask =
          TASK.test(leaf.content) && cx.parentType().name === "ListItem"
        if (!isTask) return null
        return {
          nextLine: () => false,
          finish(cx: BlockContext, { start, content }: LeafBlock) {
            const length = content.indexOf("]") + 1
            const task = cx.elt("Task", start, start + content.length, [
              cx.elt("TaskMarker", start, start + length),
              ...cx.parser.parseInline(content.slice(length), start + length),
            ])
            cx.addLeafElement(leaf, task)
            return true
          },
        }
      },
    },
  ],
}

class Checkbox extends WidgetType {
  private readonly isDone: boolean
  private readonly isReadOnly: boolean

  constructor(isDone: boolean, isReadOnly: boolean) {
    super()
    this.isDone = isDone
    this.isReadOnly = isReadOnly
  }

  eq(other: Checkbox) {
    return other.isDone === this.isDone && other.isReadOnly === this.isReadOnly
  }

  toDOM(view: EditorView) {
    const box = document.createElement("input")
    box.type = "checkbox"
    box.checked = this.isDone
    box.disabled = this.isReadOnly
    box.ariaLabel = "Done"
    // The caret stays where it is
    box.onmousedown = (e) => e.preventDefault()
    box.onclick = (e) => {
      e.preventDefault()
      const { doc } = view.state
      const line = doc.lineAt(view.posAtDOM(box))
      const from = line.from + line.text.indexOf("[") + 1
      const to = line.from + line.text.indexOf("]")
      view.dispatch({ changes: { from, to, insert: this.isDone ? " " : "x" } })
    }
    return box
  }
}

class Bullet extends WidgetType {
  eq() {
    return true
  }

  toDOM() {
    const bullet = document.createElement("span")
    bullet.textContent = "•"
    return bullet
  }
}

// MARK: Looks

const HIDDEN = Decoration.replace({})
const BULLET = Decoration.replace({ widget: new Bullet() })
const DONE = Decoration.mark({ class: "md-done" })
const MARK = Decoration.mark({ class: "md-mark" })
const LINK = Decoration.mark({ class: "md-link" })
const QUOTE = Decoration.line({ class: "md-quote" })
const CODE_LINE = Decoration.line({ class: "md-code-line" })
const RULE = Decoration.line({ class: "md-rule" })

const STYLES: Record<string, Decoration> = {
  StrongEmphasis: Decoration.mark({ class: "md-strong" }),
  Emphasis: Decoration.mark({ class: "md-emphasis" }),
  Strikethrough: Decoration.mark({ class: "md-strike" }),
  InlineCode: Decoration.mark({ class: "md-code" }),
}

type SyntaxNode = ReturnType<typeof syntaxTree>["topNode"]

function look(view: EditorView): DecorationSet {
  const { state } = view
  const { doc, readOnly } = state
  const found: Range<Decoration>[] = []
  const isEdited = (from: number, to: number) =>
    view.hasFocus &&
    !readOnly &&
    state.selection.ranges.some((range) => range.from <= to && range.to >= from)
  const hide = (from: number, to: number, isShown: boolean) => {
    if (from < to) found.push((isShown ? MARK : HIDDEN).range(from, to))
  }
  const eachLine = (from: number, to: number, decoration: Decoration) => {
    for (let line = doc.lineAt(from); ; line = doc.line(line.number + 1)) {
      found.push(decoration.range(line.from))
      if (line.to >= to) break
    }
  }

  const heading = (from: number, level: number) => {
    const line = doc.lineAt(from)
    const style = Decoration.line({ class: `md-h${Math.min(level, 3)}` })
    found.push(style.range(line.from))
    const start = /^#+\s*/.exec(line.text.slice(from - line.from))![0].length
    hide(from, from + start, isEdited(line.from, line.to))
  }
  const task = (from: number, { from: box, to, firstChild }: SyntaxNode) => {
    const end = firstChild!.to
    if (isEdited(from, end)) return
    const isDone = /x/i.test(doc.sliceString(box, end))
    const widget = new Checkbox(isDone, readOnly)
    found.push(Decoration.replace({ widget }).range(from, end))
    if (isDone && end < to) found.push(DONE.range(end, to))
  }

  for (const range of view.visibleRanges) {
    syntaxTree(state).iterate({
      ...range,
      enter({ name, from, to, node }) {
        const level = /^ATXHeading(\d)$/.exec(name)?.[1]
        if (level) {
          heading(from, Number(level))
          return
        }
        if (STYLES[name]) {
          found.push(STYLES[name].range(from, to))
          return
        }

        // Its card is there instead
        const isLink = /^(Link|Image|URL|Autolink)$/.test(name)
        if (isLink && isEmbed(state, doc.lineAt(from))) return false

        const parent = node.parent
        switch (name) {
          case "EmphasisMark":
          case "StrikethroughMark":
            hide(from, to, isEdited(parent!.from, parent!.to))
            break
          case "CodeMark":
            if (parent!.name !== "InlineCode") hide(from, to, true)
            else hide(from, to, isEdited(parent!.from, parent!.to))
            break
          case "CodeInfo":
            hide(from, to, true)
            break
          case "FencedCode":
            eachLine(from, to, CODE_LINE)
            break
          case "Blockquote":
            eachLine(from, to, QUOTE)
            break
          case "QuoteMark": {
            const line = doc.lineAt(from)
            const end = doc.sliceString(to, to + 1) === " " ? to + 1 : to
            hide(from, end, isEdited(line.from, line.to))
            break
          }
          case "HorizontalRule":
            if (isEdited(from, to)) break
            found.push(RULE.range(doc.lineAt(from).from))
            hide(from, to, false)
            break
          case "ListMark": {
            const next = node.nextSibling
            if (next?.name === "Task") {
              task(from, next)
              break
            }
            const isBullet = parent!.parent!.name === "BulletList"
            if (isBullet && !isEdited(from, to)) {
              found.push(BULLET.range(from, to))
            }
            break
          }
          case "Link": {
            const url = node.getChild("URL")
            if (!url) break
            found.push(LINK.range(from, to))
            const isShown = isEdited(from, to)
            const [open, close] = node.getChildren("LinkMark")
            hide(open.from, open.to, isShown)
            hide(close.from, to, isShown)
            return false
          }
          case "URL":
          case "Autolink":
            found.push(LINK.range(from, to))
            return false
        }
      },
    })
  }
  return Decoration.set(found, true)
}

const looks = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = look(view)
    }

    update(update: ViewUpdate) {
      const isParsed =
        syntaxTree(update.startState) !== syntaxTree(update.state)
      if (
        isParsed ||
        update.docChanged ||
        update.selectionSet ||
        update.viewportChanged ||
        update.focusChanged
      ) {
        this.decorations = look(update.view)
      }
    }
  },
  { decorations: (plugin) => plugin.decorations }
)

// MARK: Links

/** The address of the link at `position` */
function linkAt(state: EditorState, position: number): string | undefined {
  let node = syntaxTree(state).resolveInner(position, 1)
  if (node.name !== "Link" && node.parent?.name === "Link") node = node.parent
  const url = node.name === "Link" ? node.getChild("URL") : node
  if (url?.name !== "URL") return undefined
  let href = state.sliceDoc(url.from, url.to)
  if (/^www\./i.test(href)) href = `https://${href}`
  // Anyone in the channel can write any address here
  return /^(https?|mailto):/i.test(href) ? href : undefined
}

function openLinks(open: (href: string) => void): Extension {
  return EditorView.domEventHandlers({
    mousedown(e, view) {
      const { target, button, shiftKey } = e
      if (button !== 0 || shiftKey) return false
      if (!(target as Element).closest?.(".md-link")) return false
      const position = view.posAtCoords({ x: e.clientX, y: e.clientY })
      if (position === null) return false
      const { from, to } = view.state.selection.main
      const line = view.state.doc.lineAt(position)
      // In the line that you are writing it only moves the caret
      const isEdited = view.hasFocus && from <= line.to && to >= line.from
      if (isEdited && !e.ctrlKey && !e.metaKey) return false
      const href = linkAt(view.state, position)
      if (!href) return false
      e.preventDefault()
      open(href)
      return true
    },
  })
}

// MARK: Keys

/** Puts `mark` around the selection, or takes it away */
function toggleMark(mark: string): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const { length } = mark
    const changes = state.changeByRange(({ from, to }) => {
      const isMarked =
        state.sliceDoc(from - length, from) === mark &&
        state.sliceDoc(to, to + length) === mark
      if (isMarked) {
        return {
          range: EditorSelection.range(from - length, to - length),
          changes: [
            { from: from - length, to: from },
            { from: to, to: to + length },
          ],
        }
      }
      return {
        range: EditorSelection.range(from + length, to + length),
        changes: [
          { from, insert: mark },
          { from: to, insert: mark },
        ],
      }
    })
    dispatch(state.update(changes, { userEvent: "input" }))
    return true
  }
}

export function liveMarkdown(onOpenLink: (href: string) => void): Extension {
  return [
    markdown({
      base: commonmarkLanguage,
      addKeymap: false,
      completeHTMLTags: false,
      extensions: [
        Autolink,
        Strikethrough,
        Tasks,
        // A line under a text makes it a heading, also `-` of a new list
        { remove: ["SetextHeading", "IndentedCode", "HTMLBlock"] },
      ],
    }),
    looks,
    emoji,
    openLinks(onOpenLink),
    Prec.high(
      keymap.of([
        {
          key: "Enter",
          // An empty item always ends the list
          run: insertNewlineContinueMarkupCommand({ nonTightLists: false }),
        },
        { key: "Backspace", run: deleteMarkupBackward },
        // The sidebar has the same key
        { key: "Mod-b", run: toggleMark("**"), stopPropagation: true },
        { key: "Mod-i", run: toggleMark("*") },
      ])
    ),
  ]
}
