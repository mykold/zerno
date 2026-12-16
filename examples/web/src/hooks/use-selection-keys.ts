import { useEffect } from "react"

import { useMessageEditing } from "@/hooks/use-message-editing"
import { useMessageSelection } from "@/hooks/use-message-selection"

/** Shift+ArrowUp starts from the empty composer or the list, Escape leaves */
export function useSelectionKeys(
  listRef: React.RefObject<HTMLElement | null>,
  showMessage: (id: string) => void
) {
  const { composerRef, messagesByIdRef } = useMessageEditing()
  const { isSelecting, anchor, head, selectRange, clear } =
    useMessageSelection()

  useEffect(() => {
    const canStart = (target: EventTarget | null) => {
      const composer = composerRef.current
      if (composer && target === composer) return !composer.value
      return target === listRef.current
    }

    const move = (step: number) => {
      const order = [...messagesByIdRef.current.keys()]
      let id = order.at(-1)
      if (head) id = order[order.indexOf(head) + step]
      if (!id) return
      selectRange(anchor ?? id, id)
      showMessage(id)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      if (document.querySelector("[role=dialog], [role=menu]")) return
      if (!isSelecting && !canStart(e.target)) return

      if (e.key === "Escape" && isSelecting) {
        e.preventDefault()
        clear()
      }
      if (!e.shiftKey) return
      if (e.key === "ArrowUp") {
        e.preventDefault()
        move(-1)
      }
      if (e.key === "ArrowDown" && isSelecting) {
        e.preventDefault()
        move(1)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [
    listRef,
    showMessage,
    composerRef,
    messagesByIdRef,
    isSelecting,
    anchor,
    head,
    selectRange,
    clear,
  ])
}
