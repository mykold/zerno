import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react"

import { useCopyMessages } from "@/hooks/use-copy-messages"
import { useMessageEditing } from "@/hooks/use-message-editing"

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

  const copySelected = useCallback(() => {
    const messages = [...messagesByIdRef.current.values()]
    copyMessages(messages.filter((message) => selection.ids.has(message.id)))
    clear()
  }, [messagesByIdRef, copyMessages, selection.ids, clear])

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
    }),
    [
      selection,
      isSelecting,
      toggle,
      selectRange,
      dropDeleted,
      clear,
      copySelected,
    ]
  )

  return (
    <MessageSelectionContext.Provider value={value}>
      {children}
    </MessageSelectionContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useMessageSelection() {
  const context = useContext(MessageSelectionContext)
  if (!context) {
    throw new Error(
      "useMessageSelection must be used within a MessageSelectionProvider"
    )
  }
  return context
}
