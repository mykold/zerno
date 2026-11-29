import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react"

import type { ZernoMessage } from "@/service"

interface MessageEditingContextValue {
  editingId: string | null
  startEditing: (id: string) => void
  stopEditing: () => void
  replyingTo: ZernoMessage | null
  startReplying: (message: ZernoMessage) => void
  stopReplying: () => void
  composerRef: React.RefObject<HTMLTextAreaElement | null>
  lastOwnMessageIdRef: React.RefObject<string | null>
}

const MessageEditingContext = createContext<MessageEditingContextValue | null>(
  null
)

export interface MessageEditingProviderProps {
  children: React.ReactNode
}

export function MessageEditingProvider({
  children,
}: MessageEditingProviderProps) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [replyingTo, setReplyingTo] = useState<ZernoMessage | null>(null)
  const lastOwnMessageIdRef = useRef<string | null>(null)
  const composerRef = useRef<HTMLTextAreaElement | null>(null)

  const stopEditing = useCallback(() => {
    setEditingId(null)
    composerRef.current?.focus()
  }, [])

  const startReplying = useCallback((message: ZernoMessage) => {
    setReplyingTo(message)
    composerRef.current?.focus()
  }, [])

  const stopReplying = useCallback(() => setReplyingTo(null), [])

  const value = useMemo(
    () => ({
      editingId,
      startEditing: setEditingId,
      stopEditing,
      replyingTo,
      startReplying,
      stopReplying,
      composerRef,
      lastOwnMessageIdRef,
    }),
    [editingId, stopEditing, replyingTo, startReplying, stopReplying]
  )

  return (
    <MessageEditingContext.Provider value={value}>
      {children}
    </MessageEditingContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useMessageEditing() {
  const context = useContext(MessageEditingContext)
  if (!context) {
    throw new Error(
      "useMessageEditing must be used within a MessageEditingProvider"
    )
  }
  return context
}
