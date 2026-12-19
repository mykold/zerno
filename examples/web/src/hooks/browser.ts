import { useEffect, useRef, useState, useSyncExternalStore } from "react"

const COARSE_POINTER = "(pointer: coarse)"

function onPointerChange(onChange: () => void) {
  const mql = window.matchMedia(COARSE_POINTER)
  mql.addEventListener("change", onChange)
  return () => mql.removeEventListener("change", onChange)
}

export function useIsTouch() {
  return useSyncExternalStore(
    onPointerChange,
    () => window.matchMedia(COARSE_POINTER).matches
  )
}

function onVisibilityChange(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange)
  return () => document.removeEventListener("visibilitychange", onChange)
}

/** Whether the tab is on screen */
export function useVisible() {
  return useSyncExternalStore(onVisibilityChange, () => !document.hidden)
}

/** The size of the element that gets `ref`, zero until it is measured */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize({ width, height })
    })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])

  return { ref, ...size }
}

// MARK: useLongPress

const LONG_PRESS_MS = 350
const MOVE_TOLERANCE_PX = 10

export function useLongPress(onLongPress: () => void) {
  const timer = useRef(0)
  const start = useRef<{ x: number; y: number }>(undefined)
  const isFired = useRef(false)

  const cancel = () => {
    clearTimeout(timer.current)
    start.current = undefined
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") return
    e.preventDefault()
    start.current = { x: e.clientX, y: e.clientY }
    isFired.current = false
    timer.current = window.setTimeout(() => {
      isFired.current = true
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

  // Lifting the finger would click whatever has opened under it
  const onTouchEnd = (e: React.TouchEvent) => {
    if (isFired.current) e.preventDefault()
  }

  const onContextMenu = (e: React.MouseEvent) => {
    if (start.current) e.preventDefault()
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onTouchEnd,
    onContextMenu,
  }
}
