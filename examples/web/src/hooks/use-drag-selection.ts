import { useEffect, useRef } from "react"

import { useMessageSelection } from "@/hooks/use-message-selection"

const EDGE_PX = 32
const MAX_SPEED_PX = 24

function messageAt(list: HTMLElement, y: number): string | undefined {
  const rows = list.querySelectorAll<HTMLElement>("[data-message-id]")
  let id = rows[0]?.dataset.messageId
  for (const row of rows) {
    if (row.getBoundingClientRect().top > y) break
    id = row.dataset.messageId
  }
  return id
}

function scrollSpeed(list: HTMLElement, y: number): number {
  const { top, bottom } = list.getBoundingClientRect()
  let distance = 0
  if (y < top + EDGE_PX) distance = y - top - EDGE_PX
  if (y > bottom - EDGE_PX) distance = y - bottom + EDGE_PX
  const speed = distance / 4
  return Math.max(-MAX_SPEED_PX, Math.min(MAX_SPEED_PX, speed))
}

/** A mouse drag that leaves its message selects whole messages */
export function useDragSelection(
  listRef: React.RefObject<HTMLElement | null>,
  onScrollUp: () => void
) {
  const { selectRange } = useMessageSelection()
  const stopRef = useRef<() => void>(undefined)
  useEffect(() => () => stopRef.current?.(), [])

  return (e: React.PointerEvent) => {
    const list = listRef.current
    const target = e.target as HTMLElement
    if (e.pointerType !== "mouse" || e.button !== 0) return
    // Dialogs and menus of a message bubble here through the React tree
    if (!list?.contains(target) || target.closest("textarea")) return

    const anchor = messageAt(list, e.clientY)
    if (!anchor) return
    let head = anchor
    let isDragging = false
    let y = e.clientY
    let frame = 0

    const update = () => {
      const { top, bottom } = list.getBoundingClientRect()
      const id = messageAt(list, Math.max(top, Math.min(bottom, y)))
      if (!id || id === head) return
      head = id
      isDragging = true
      selectRange(anchor, head)
    }

    const autoScroll = () => {
      frame = requestAnimationFrame(autoScroll)
      if (!isDragging) return
      const speed = scrollSpeed(list, y)
      if (speed === 0) return
      if (speed < 0) onScrollUp()
      list.scrollTop += speed
      update()
    }

    const onMove = (e: PointerEvent) => {
      y = e.clientY
      update()
    }

    const stop = () => {
      cancelAnimationFrame(frame)
      // The click comes right after pointerup
      setTimeout(() => window.removeEventListener("click", onClick, true))
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", stop)
      window.removeEventListener("pointercancel", stop)
    }

    // Ending on the row it started from clicks it, which would deselect it
    const onClick = (e: MouseEvent) => {
      if (isDragging) e.stopPropagation()
    }

    stopRef.current?.()
    stopRef.current = stop
    frame = requestAnimationFrame(autoScroll)
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", stop)
    window.addEventListener("click", onClick, { capture: true, once: true })
    window.addEventListener("pointercancel", stop)
  }
}
