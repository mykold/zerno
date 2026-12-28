import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { toast } from "sonner"

import { useNames } from "@/hooks/accounts"
import { useMessageEditing } from "@/hooks/message-editing"
import { messagesToText } from "@/lib/messages-to-text"
import type { ZernoMessage } from "@/service"

interface Selection {
  ids: ReadonlySet<string>
  /** The last range, Shift moves its head while the anchor stays */
  anchor?: string
  head?: string
}

const NOTHING: Selection = { ids: new Set() }

interface MessageSelectionContextValue extends Selection {
  isSelecting: boolean
  toggle: (id: string) => void
  /** Replaces the last range when it started at the same message */
  selectRange: (anchor: string, head: string) => void
  /** Deselects the messages that were deleted meanwhile */
  dropDeleted: () => void
  clear: () => void
  copySelected: () => void
  /** The messages you are picking a channel for */
  forwarding: ZernoMessage[]
  forward: (messages: ZernoMessage[]) => void
  forwardSelected: () => void
  /** Ends the selection, returns its messages in the order of the chat */
  takeSelected: () => ZernoMessage[]
}

const MessageSelectionContext =
  createContext<MessageSelectionContextValue | null>(null)

function idsBetween(order: string[], a: string, b: string): string[] {
  const from = order.indexOf(a)
  const to = order.indexOf(b)
  return order.slice(Math.min(from, to), Math.max(from, to) + 1)
}

export function MessageSelectionProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const { messagesByIdRef } = useMessageEditing()
  const copyMessages = useCopyMessages()
  const [selection, setSelection] = useState(NOTHING)
  const [forwarding, forward] = useState<ZernoMessage[]>([])
  const isSelecting = selection.ids.size > 0

  const clear = useCallback(() => setSelection(NOTHING), [])

  const toggle = useCallback((id: string) => {
    setSelection((current) => {
      const ids = new Set(current.ids)
      if (!ids.delete(id)) ids.add(id)
      if (ids.size === 0) return NOTHING
      return { ids, anchor: id, head: id }
    })
  }, [])

  const selectRange = useCallback(
    (anchor: string, head: string) => {
      const order = [...messagesByIdRef.current.keys()]
      setSelection((current) => {
        const ids = new Set(current.ids)
        if (current.anchor === anchor) {
          for (const id of idsBetween(order, anchor, current.head!)) {
            ids.delete(id)
          }
        }
        for (const id of idsBetween(order, anchor, head)) ids.add(id)
        return { ids, anchor, head }
      })
    },
    [messagesByIdRef]
  )

  const dropDeleted = useCallback(() => {
    const messages = messagesByIdRef.current
    setSelection((current) => {
      const left = [...current.ids].filter((id) => messages.has(id))
      if (left.length === current.ids.size) return current
      if (left.length === 0) return NOTHING
      return { ids: new Set(left) }
    })
  }, [messagesByIdRef])

  const takeSelected = useCallback(() => {
    const messages = [...messagesByIdRef.current.values()]
    clear()
    return messages.filter((message) => selection.ids.has(message.id))
  }, [messagesByIdRef, selection.ids, clear])

  const copySelected = useCallback(() => {
    copyMessages(takeSelected())
  }, [copyMessages, takeSelected])

  const forwardSelected = useCallback(() => {
    forward(takeSelected())
  }, [takeSelected])

  // Text that was selected before would stay marked under the messages
  useEffect(() => {
    const text = getSelection()
    if (isSelecting && !text?.isCollapsed) text?.removeAllRanges()
  }, [isSelecting])

  // The event and not the keys, which differ between layouts and systems
  useEffect(() => {
    if (!isSelecting) return
    const onCopy = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, textarea")) return
      e.preventDefault()
      copySelected()
    }
    document.addEventListener("copy", onCopy)
    return () => document.removeEventListener("copy", onCopy)
  }, [isSelecting, copySelected])

  const value = useMemo(
    () => ({
      ...selection,
      isSelecting,
      toggle,
      selectRange,
      dropDeleted,
      clear,
      copySelected,
      forwarding,
      forward,
      forwardSelected,
      takeSelected,
    }),
    [
      selection,
      isSelecting,
      toggle,
      selectRange,
      dropDeleted,
      clear,
      copySelected,
      forwarding,
      forwardSelected,
      takeSelected,
    ]
  )

  return (
    <MessageSelectionContext.Provider value={value}>
      {children}
    </MessageSelectionContext.Provider>
  )
}

/* eslint-disable react-refresh/only-export-components */

export function useMessageSelection() {
  const context = useContext(MessageSelectionContext)
  if (!context) {
    throw new Error(
      "useMessageSelection must be used within a MessageSelectionProvider"
    )
  }
  return context
}

// MARK: useDragSelection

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
      // From whole messages on, the text that it began with is not selected
      if (!isDragging) getSelection()?.removeAllRanges()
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

// MARK: useSelectionKeys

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
      if (composer && target === composer.element) return !composer.value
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
      if (!e.shiftKey || e.altKey) return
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

// MARK: useCopyMessages

export function useCopyMessages() {
  const nameOf = useNames()
  return useCallback(
    async (messages: ZernoMessage[]) => {
      try {
        await navigator.clipboard.writeText(messagesToText(messages, nameOf))
      } catch (e) {
        const message = (e as Error).message
        toast.error("Could not copy", { description: message })
        return
      }
      if (messages.length === 1) toast.success("Message copied")
      else toast.success(`${messages.length} messages copied`)
    },
    [nameOf]
  )
}
