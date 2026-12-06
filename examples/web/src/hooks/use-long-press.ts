import { useRef } from "react"

const LONG_PRESS_MS = 350
const MOVE_TOLERANCE_PX = 10

/** A touch held still, for the handlers of a Radix `ContextMenuTrigger` */
export function useLongPress(onLongPress: () => void) {
  const timer = useRef(0)
  const start = useRef<{ x: number; y: number }>(undefined)

  const cancel = () => {
    clearTimeout(timer.current)
    start.current = undefined
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") return
    // Radix opens its own menu after 700 ms unless the event is handled
    e.preventDefault()
    start.current = { x: e.clientX, y: e.clientY }
    timer.current = window.setTimeout(() => {
      navigator.vibrate?.(10)
      onLongPress()
    }, LONG_PRESS_MS)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!start.current) return
    const distance = Math.hypot(
      e.clientX - start.current.x,
      e.clientY - start.current.y
    )
    if (distance > MOVE_TOLERANCE_PX) cancel()
  }

  // Android fires its own contextmenu while the finger is still down
  const onContextMenu = (e: React.MouseEvent) => {
    if (start.current) e.preventDefault()
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu,
  }
}
