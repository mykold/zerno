import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import type { LiveField } from "@/components/live-input"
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

const ACTIVITY = ["pointermove", "pointerdown", "keydown", "wheel", "focus"]

/** Whether the person did anything here in the last `idleMs` */
export function useActive(idleMs: number): boolean {
  const [isActive, setIsActive] = useState(true)

  useEffect(() => {
    let last = Date.now()
    const onActivity = () => {
      last = Date.now()
      setIsActive(true)
    }
    const check = () => {
      if (Date.now() - last > idleMs) setIsActive(false)
    }
    const timer = setInterval(check, 10_000)
    const options = { passive: true, capture: true }
    for (const name of ACTIVITY) {
      window.addEventListener(name, onActivity, options)
    }
    document.addEventListener("visibilitychange", onActivity)
    return () => {
      clearInterval(timer)
      for (const name of ACTIVITY) {
        window.removeEventListener(name, onActivity, options)
      }
      document.removeEventListener("visibilitychange", onActivity)
    }
  }, [idleMs])

  return isActive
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

// MARK: useMinute

const MINUTE_MS = 60_000

function onTick(listener: () => void) {
  const timer = setInterval(listener, 10_000)
  return () => clearInterval(timer)
}

/** Renders again every minute, so "5 min ago" stays true */
export function useMinute(): number {
  return useSyncExternalStore(onTick, () => Math.floor(Date.now() / MINUTE_MS))
}

// MARK: useDay

const dayListeners = new Set<() => void>()
let midnight: ReturnType<typeof setTimeout> | undefined

function waitForMidnight() {
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  midnight = setTimeout(() => {
    waitForMidnight()
    for (const listener of dayListeners) listener()
  }, next.getTime() - now.getTime())
}

/** One timer for everyone: every message on screen has a date */
function onDay(listener: () => void) {
  if (dayListeners.size === 0) waitForMidnight()
  dayListeners.add(listener)
  return () => {
    dayListeners.delete(listener)
    if (dayListeners.size === 0) clearTimeout(midnight)
  }
}

/** Renders again at midnight, so "today" stays true */
export function useDay(): string {
  return useSyncExternalStore(onDay, () => new Date().toDateString())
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

// MARK: useTouchGestures

const LONG_PRESS_MS = 350
const MOVE_TOLERANCE_PX = 10
const DOUBLE_TAP_MS = 300
const SWIPE_PX = 56
const LONGEST_SWIPE_PX = 72

/** Code and tables that are wider than the message move under the finger */
function scrollsSideways(target: Element, within: Element): boolean {
  for (let el = target; el !== within; el = el.parentElement!) {
    if (!el.parentElement) return false
    if (el.scrollWidth <= el.clientWidth) continue
    if (/auto|scroll/.test(getComputedStyle(el).overflowX)) return true
  }
  return false
}

export type Swipe = "started" | "reached"

export interface TouchGestures {
  onLongPress: (target: Element) => void
  onDoubleTap?: () => void
  onSwipeLeft?: () => void
}

/**
 * What a finger does on an element that has `touch-pan-y`. The element follows
 * a swipe; letting go does it once `swipe` is `"reached"`. A dialog that is opened
 * from inside of it keeps its touches: they come here only through React
 */
export function useTouchGestures({
  onLongPress,
  onDoubleTap,
  onSwipeLeft,
}: TouchGestures) {
  const [swipe, setSwipe] = useState<Swipe>()
  const timer = useRef(0)
  const start = useRef<{ x: number; y: number; canSwipe: boolean }>(undefined)
  const swiped = useRef<number>(undefined)
  const lastTap = useRef(0)
  const isFired = useRef(false)

  const end = (e: React.PointerEvent<HTMLElement>) => {
    clearTimeout(timer.current)
    start.current = undefined
    if (swiped.current === undefined) return
    swiped.current = undefined
    setSwipe(undefined)
    e.currentTarget.style.transition = "transform 150ms ease-out"
    e.currentTarget.style.transform = ""
  }

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse") return
    const target = e.target as Element
    if (!e.currentTarget.contains(target)) return
    e.preventDefault()
    // A second finger zooms
    if (!e.isPrimary) {
      end(e)
      return
    }
    start.current = {
      x: e.clientX,
      y: e.clientY,
      canSwipe:
        !!onSwipeLeft &&
        // A finger moves along a voice message or a video
        !target.closest("input, [data-slot=slider]") &&
        !scrollsSideways(target, e.currentTarget),
    }
    isFired.current = false
    timer.current = window.setTimeout(() => {
      isFired.current = true
      navigator.vibrate?.(10)
      onLongPress(target)
    }, LONG_PRESS_MS)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!start.current || isFired.current) return
    const x = e.clientX - start.current.x
    const y = e.clientY - start.current.y
    if (swiped.current === undefined) {
      if (Math.hypot(x, y) <= MOVE_TOLERANCE_PX) return
      if (!start.current.canSwipe || -x < 2 * Math.abs(y)) {
        end(e)
        return
      }
      clearTimeout(timer.current)
      e.currentTarget.style.transition = "none"
    }
    const distance = Math.min(Math.max(-x, 0), LONGEST_SWIPE_PX)
    const wasReached = (swiped.current ?? 0) >= SWIPE_PX
    const isReached = distance >= SWIPE_PX
    if (isReached && !wasReached) navigator.vibrate?.(10)
    swiped.current = distance
    setSwipe(isReached ? "reached" : "started")
    e.currentTarget.style.transform = `translateX(${-distance}px)`
  }

  const onPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const distance = swiped.current
    const isTap = start.current && !isFired.current && distance === undefined
    end(e)
    if (distance !== undefined && distance >= SWIPE_PX) onSwipeLeft?.()

    // Links, photos and polls have a tap of their own
    if (
      !isTap ||
      (e.target as Element).closest(
        "a, button, input, video, [data-slot=slider]"
      )
    ) {
      lastTap.current = 0
      return
    }
    if (e.timeStamp - lastTap.current > DOUBLE_TAP_MS) {
      lastTap.current = e.timeStamp
      return
    }
    lastTap.current = 0
    onDoubleTap?.()
  }

  // Lifting the finger would click whatever has opened under it
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!e.currentTarget.contains(e.target as Element)) return
    if (isFired.current) e.preventDefault()
  }

  const onContextMenu = (e: React.MouseEvent) => {
    if (start.current) e.preventDefault()
  }

  const handlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: end,
    onTouchEnd,
    onContextMenu,
  }
  return { swipe, handlers }
}

// MARK: useShortcut

const OPEN_OVERLAY =
  "[role=dialog]:not([data-state=closed]), [role=menu]:not([data-state=closed])"

/**
 * Unless something on the page took the keys, or a dialog or menu is open.
 * Without `onPress` the keys are left to others
 */
export function useShortcut(
  name: ShortcutName,
  onPress: (() => void) | undefined
) {
  const onPressRef = useRef(onPress)
  useEffect(() => {
    onPressRef.current = onPress
  })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      if (!onPressRef.current || !isPressed(e, SHORTCUTS[name])) return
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
  composerRef: React.RefObject<LiveField | null>,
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
