import { useReducer } from "react"

import type { PictureEdit } from "@/lib/picture-edit"
import type { ZernoUnsentFile } from "@/service"

// MARK: useEditHistory

interface History {
  past: PictureEdit[]
  edit: PictureEdit
  future: PictureEdit[]
}

type HistoryAction =
  | { type: "commit" | "adjust"; edit: PictureEdit }
  | { type: "forget"; id: string }
  | { type: "undo" | "redo" }

function reduceHistory(history: History, action: HistoryAction): History {
  const { past, edit, future } = history
  switch (action.type) {
    case "commit":
      return { past: [...past, edit], edit: action.edit, future: [] }
    case "adjust":
      return { ...history, edit: action.edit }
    case "forget": {
      const has = ({ things }: PictureEdit) =>
        things.some(({ id }) => id === action.id)
      const previous = past.at(-1)
      if (previous && !has(previous)) {
        return { past: past.slice(0, -1), edit: previous, future: [] }
      }
      const things = edit.things.filter(({ id }) => id !== action.id)
      return { ...history, edit: { ...edit, things } }
    }
    case "undo":
      if (past.length === 0) return history
      return {
        past: past.slice(0, -1),
        edit: past.at(-1)!,
        future: [edit, ...future],
      }
    case "redo":
      if (future.length === 0) return history
      return {
        past: [...past, edit],
        edit: future[0],
        future: future.slice(1),
      }
  }
}

/** The changes of a picture, with a way back */
export function useEditHistory(start: PictureEdit) {
  const [{ past, edit, future }, dispatch] = useReducer(reduceHistory, {
    past: [],
    edit: start,
    future: [],
  })

  return {
    edit,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    /** A new step */
    commit: (edit: PictureEdit) => dispatch({ type: "commit", edit }),
    /** The same step goes on, like a line that is still drawn */
    adjust: (edit: PictureEdit) => dispatch({ type: "adjust", edit }),
    /** Takes a thing out as if it was never added */
    forget: (id: string) => dispatch({ type: "forget", id }),
    undo: () => dispatch({ type: "undo" }),
    redo: () => dispatch({ type: "redo" }),
  }
}

// MARK: Changed before

export interface ChangedPicture {
  original: ZernoUnsentFile
  edit: PictureEdit
}

// Until it is sent, a photo opens with all that was done to it
const changed = new WeakMap<ZernoUnsentFile, ChangedPicture>()

export function rememberChange(file: ZernoUnsentFile, change: ChangedPicture) {
  changed.set(file, change)
}

export function changeOf(file: ZernoUnsentFile): ChangedPicture | undefined {
  return changed.get(file)
}
