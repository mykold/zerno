import { useSearchParams } from "react-router"
import { isValidAutomergeUrl } from "@automerge/automerge-repo"
import type { AutomergeUrl } from "zerno-core"

/** What is open next to the chat */
export type NotesView = "list" | AutomergeUrl

/** Kept in the URL, so going back and reloading work */
export function useNotesView() {
  const [params, setParams] = useSearchParams()
  const param = params.get("notes")

  let view: NotesView | undefined
  if (param) view = isValidAutomergeUrl(param) ? param : "list"

  const open = (view: NotesView) =>
    setParams((params) => {
      params.delete("channel")
      params.set("notes", view)
      return params
    })
  const close = () =>
    setParams((params) => {
      params.delete("notes")
      return params
    })
  return { view, open, close }
}
