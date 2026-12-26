import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import { isPressed, SHORTCUTS, type ShortcutName } from "@/lib/shortcuts"

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query)
      media.addEventListener("change", onChange)
      return () => media.removeEventListener("change", onChange)
    },
    [query]
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

export function useIsTouch() {
  return useMediaQuery("(pointer: coarse)")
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

// MARK: useCopied

const COPIED_MS = 2000

/** Whether something was copied a moment ago, and what to call when it is */
export function useCopied(): [boolean, () => void] {
  const [copies, setCopies] = useState(0)
  const [isCopied, setIsCopied] = useState(false)

  useEffect(() => {
    if (copies === 0) return
    const timer = setTimeout(() => setIsCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copies])

  const showCopied = () => {
    setIsCopied(true)
    setCopies(copies + 1)
  }
  return [isCopied, showCopied]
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

// MARK: useShortcut

const OPEN_OVERLAY =
  "[role=dialog]:not([data-state=closed]), [role=menu]:not([data-state=closed])"

/** Unless something on the page took the keys, or a dialog or menu is open */
export function useShortcut(name: ShortcutName, onPress: () => void) {
  const onPressRef = useRef(onPress)
  useEffect(() => {
    onPressRef.current = onPress
  })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      if (!isPressed(e, SHORTCUTS[name])) return
      // One that fades out is closed already
      if (document.querySelector(OPEN_OVERLAY)) return
      e.preventDefault()
      onPressRef.current()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [name])
}

// MARK: useTypeAnywhere

/** A printable key pressed outside any field starts a message */
export function useTypeAnywhere(
  composerRef: React.RefObject<HTMLTextAreaElement | null>,
  enabled: boolean
) {
  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (e: KeyboardEvent) => {
      const composer = composerRef.current
      if (!composer || e.defaultPrevented || e.isComposing) return
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return
      // Space presses the focused button
      if (e.key === " ") return
      const target = e.target as HTMLElement
      if (target.closest("input, textarea, select, [contenteditable]")) return
      if (document.querySelector("[role=dialog], [role=menu]")) return
      // The key's input goes to the field focused during keydown
      composer.focus()
      const end = composer.value.length
      composer.setSelectionRange(end, end)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [composerRef, enabled])
}
