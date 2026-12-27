import { EditorView } from "@codemirror/view"

/** A field where text is written: an editor, an input or a textarea */
export interface WrittenField {
  element: HTMLElement
  /** The line up to the caret, `undefined` when something is selected */
  before: () => string | undefined
  /** Puts `text` in place of the last `length` characters before the caret */
  replace: (length: number, text: string) => void
  /** Where to show what is about the last `length` characters */
  rect: (length: number) => DOMRect
}

/** Editors always, other fields only with `data-emoji-codes` */
export function writtenField(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return undefined
  const content = target.closest<HTMLElement>(".cm-content")
  const view = content && EditorView.findFromDOM(content)
  if (view) return editorField(view)
  if (!target.matches("[data-emoji-codes]")) return undefined
  return plainField(target as HTMLInputElement | HTMLTextAreaElement)
}

function editorField(view: EditorView): WrittenField {
  return {
    element: view.contentDOM,
    before() {
      const { doc, selection } = view.state
      const { head, empty } = selection.main
      if (!empty) return undefined
      return doc.sliceString(doc.lineAt(head).from, head)
    },
    replace(length, text) {
      const { head } = view.state.selection.main
      view.dispatch({
        changes: { from: head - length, to: head, insert: text },
        selection: { anchor: head - length + text.length },
        userEvent: "input.complete",
        scrollIntoView: true,
      })
    },
    rect(length) {
      const { head } = view.state.selection.main
      const place = view.coordsAtPos(Math.max(0, head - length))
      if (!place) return view.dom.getBoundingClientRect()
      const { left, top, bottom } = place
      return new DOMRect(left, top, 0, bottom - top)
    },
  }
}

function plainField(field: HTMLInputElement | HTMLTextAreaElement) {
  return {
    element: field,
    before() {
      const { value, selectionStart, selectionEnd } = field
      if (selectionStart !== selectionEnd) return undefined
      return value.slice(0, selectionStart!).split("\n").at(-1)
    },
    replace(length: number, text: string) {
      const caret = field.selectionStart!
      field.setSelectionRange(caret - length, caret)
      // Old, but the only way that React hears about and Ctrl+Z takes back
      document.execCommand("insertText", false, text)
    },
    rect: () => field.getBoundingClientRect(),
  }
}
