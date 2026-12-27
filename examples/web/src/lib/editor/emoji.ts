import {
  Decoration,
  MatchDecorator,
  ViewPlugin,
  type DecorationSet,
  type EditorView,
  type ViewUpdate,
} from "@codemirror/view"

import { EMOJI_PATTERN } from "@/lib/emoji-pattern"

const matcher = new MatchDecorator({
  regexp: new RegExp(EMOJI_PATTERN, "gv"),
  decoration: Decoration.mark({ class: "md-emoji" }),
})

/** Draws emoji with our font, they stay text */
export const emoji = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = matcher.createDeco(view)
    }

    update(update: ViewUpdate) {
      this.decorations = matcher.updateDeco(update, this.decorations)
    }
  },
  { decorations: (plugin) => plugin.decorations }
)
