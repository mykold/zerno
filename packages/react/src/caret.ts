import {
  getCursor,
  getCursorPosition,
} from "@automerge/automerge-repo/slim";
import type { Doc, Prop } from "@automerge/automerge/slim";

/**
 * A place in a collaborative text that follows edits around it. Held by the
 * character before it, so that two people who write at the end of a text do
 * not push each other's caret past their words. `null` is the very start.
 */
export type Caret = { cursor: string; offset: number } | null;

/**
 * Remembers a place in the text at `path`, to find it again after others have
 * changed the text.
 *
 * @example
 * ```ts
 * const caret = holdCaret(note.fullDoc(), ["text"], textarea.selectionStart);
 * // Later, whatever was written meanwhile
 * const position = findCaret(note.fullDoc(), ["text"], caret);
 * ```
 */
export function holdCaret<T>(doc: Doc<T>, path: Prop[], position: number): Caret {
  if (position === 0) return null;
  const cursor = getCursor(doc, path, position - 1, "before");
  return { cursor, offset: position - getCursorPosition(doc, path, cursor) };
}

/**
 * Where the place is now. Throws when the text does not have the character of
 * the caret yet.
 */
export function findCaret<T>(doc: Doc<T>, path: Prop[], caret: Caret): number {
  if (!caret) return 0;
  return getCursorPosition(doc, path, caret.cursor) + caret.offset;
}
