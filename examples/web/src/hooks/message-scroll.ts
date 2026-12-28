import { useCallback, useEffect, useRef, useState } from "react"

const STICK_THRESHOLD = 32
// A finger moves a little in every tap
const TAP_MOVE = 10
const UNSTICK_KEYS = ["ArrowUp", "PageUp", "Home"]

function isNearBottom(el: HTMLElement): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_THRESHOLD
}

/**
 * Whether to keep the newest messages in view. Only scrolling up away from the
 * bottom unsticks, not the scroll Virtuoso adjusts while heights change:
 * Virtuoso's own at-bottom state turns false when a shown message grows and
 * stops following
 */
export function useStickToBottom(options: {
  isStuck: boolean
  /** A list that loads or jumps passes the bottom, which is not reading there */
  isJumping: boolean
}) {
  const listRef = useRef<HTMLElement>(null)
  const isStuckRef = useRef(options.isStuck)
  const isJumpingRef = useRef(options.isJumping)
  const reportedAtBottomRef = useRef(false)
  const detachRef = useRef<() => void>(undefined)
  // Virtuoso reports it on mount, after the jump to the first unread
  const [isAtBottom, setIsAtBottom] = useState(false)

  // By the rendered height: Virtuoso's scrollToIndex goes by its estimate,
  // short of the bottom while new messages are still being measured
  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      const el = listRef.current
      if (el) el.scrollTop = el.scrollHeight
    })
  }, [])

  const stick = useCallback(() => {
    isStuckRef.current = true
    scrollToBottom()
  }, [scrollToBottom])

  const unstick = useCallback(() => {
    isStuckRef.current = false
  }, [])

  const isStuck = useCallback(() => isStuckRef.current, [])

  // Virtuoso also reports the bottom for a moment before the jump to the first
  // unread, which would mark everything as read, so the rendered height has to
  // agree
  const onAtBottomChange = useCallback((atBottom: boolean) => {
    reportedAtBottomRef.current = atBottom
    if (!atBottom) {
      setIsAtBottom(false)
      return
    }
    requestAnimationFrame(() => {
      const el = listRef.current
      if (!el || !reportedAtBottomRef.current || isJumpingRef.current) return
      if (!isNearBottom(el)) return
      isStuckRef.current = true
      setIsAtBottom(true)
    })
  }, [])

  // On an iPhone Virtuoso corrects the height only once the list stands still,
  // which moves the bottom away from where the scroll has ended
  const onScrollingChange = useCallback((isScrolling: boolean) => {
    if (isScrolling) return
    requestAnimationFrame(() => {
      const el = listRef.current
      if (!el || !isStuckRef.current) return
      if (!isNearBottom(el)) el.scrollTop = el.scrollHeight
    })
  }, [])

  const onHeightChange = useCallback(
    (height: number) => {
      const el = listRef.current
      if (!el) return
      el.style.setProperty("--list-height", `${height}px`)
      if (!isStuckRef.current) return
      // Before it is painted, and again once Virtuoso has moved the list itself
      el.scrollTop = el.scrollHeight
      scrollToBottom()
    },
    [scrollToBottom]
  )

  const startJump = useCallback(() => {
    isStuckRef.current = false
    isJumpingRef.current = true
  }, [])

  const endJump = useCallback(() => {
    isJumpingRef.current = false
    onAtBottomChange(reportedAtBottomRef.current)
  }, [onAtBottomChange])

  const attach = useCallback(
    (el: HTMLElement | Window | null) => {
      detachRef.current?.()
      listRef.current = null
      if (!(el instanceof HTMLElement)) return
      listRef.current = el

      let last = { top: el.scrollTop, height: el.scrollHeight }
      const onScroll = () => {
        if (isJumpingRef.current) return
        const isUp = el.scrollTop < last.top && el.scrollHeight === last.height
        if (isNearBottom(el)) isStuckRef.current = true
        else if (isUp) isStuckRef.current = false
        last = { top: el.scrollTop, height: el.scrollHeight }
      }
      // A hand scrolling up unsticks even when every scroll it makes comes
      // with a height change, as Virtuoso measures the messages it reaches
      const onScrollUp = () => {
        if (el.scrollHeight > el.clientHeight) isStuckRef.current = false
      }
      const onWheel = (e: WheelEvent) => {
        if (e.deltaY < 0) onScrollUp()
      }
      let touchY = 0
      const onTouchStart = (e: TouchEvent) => {
        touchY = e.touches[0].clientY
      }
      const onTouchMove = (e: TouchEvent) => {
        if (e.touches[0].clientY > touchY + TAP_MOVE) onScrollUp()
      }
      const onKeyDown = (e: KeyboardEvent) => {
        if (UNSTICK_KEYS.includes(e.key)) onScrollUp()
      }

      const listeners = new AbortController()
      const options = { passive: true, signal: listeners.signal }
      el.addEventListener("scroll", onScroll, options)
      el.addEventListener("wheel", onWheel, options)
      el.addEventListener("touchstart", onTouchStart, options)
      el.addEventListener("touchmove", onTouchMove, options)
      el.addEventListener("keydown", onKeyDown, options)
      // The on-screen keyboard makes the list smaller
      const observer = new ResizeObserver(() => {
        if (isStuckRef.current) scrollToBottom()
      })
      observer.observe(el)

      detachRef.current = () => {
        listeners.abort()
        observer.disconnect()
      }
    },
    [scrollToBottom]
  )

  return {
    listRef,
    attach,
    isAtBottom,
    isStuck,
    stick,
    unstick,
    startJump,
    endJump,
    onAtBottomChange,
    onScrollingChange,
    onHeightChange,
  }
}

// MARK: useBlink

const BLINK_MS = 1500

/** The message to blink, and what makes one blink */
export function useBlink(onEnd: () => void) {
  const [blinkingId, setBlinkingId] = useState<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timerRef.current), [])

  const blink = useCallback(
    (id: string) => {
      clearTimeout(timerRef.current)
      requestAnimationFrame(() => {
        // Without it for a frame, so the same message blinks again
        setBlinkingId(null)
        requestAnimationFrame(() => setBlinkingId(id))
      })
      timerRef.current = setTimeout(() => {
        setBlinkingId(null)
        onEnd()
      }, BLINK_MS)
    },
    [onEnd]
  )

  return { blinkingId, blink }
}
