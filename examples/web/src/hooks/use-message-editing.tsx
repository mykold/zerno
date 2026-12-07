import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo/slim"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import type { ZernoMessage } from "@/service"

interface MessageEditingContextValue {
  channelUrl: AutomergeUrl
  editingId: string | null
  startEditing: (id: string) => void
  stopEditing: () => void
  replyToId: string | undefined
  /** The replied message, `null` when it is not loaded on this device */
  replyingTo: ZernoMessage | null | undefined
  /** The list resolves {@link replyToId}, it holds the loaded messages */
  showReplyingTo: (message: ZernoMessage | null | undefined) => void
  startReplying: (message: ZernoMessage) => void
  stopReplying: () => void
  composerRef: React.RefObject<HTMLTextAreaElement | null>
  messagesByIdRef: React.RefObject<Map<string, ZernoMessage>>
  lastOwnMessageIdRef: React.RefObject<string | null>
}

const MessageEditingContext = createContext<MessageEditingContextValue | null>(
  null
)

export interface MessageEditingProviderProps {
  channelUrl: AutomergeUrl
  children: React.ReactNode
}

/** Editing and replying live in the workspace draft, the same on all devices */
export function MessageEditingProvider({
  channelUrl,
  children,
}: MessageEditingProviderProps) {
  const { service, workspace } = useAppContext()
  const editingId = useDocSelector(
    workspace,
    (d) => d.drafts?.[channelUrl]?.edit?.id ?? null
  )
  const replyToId = useDocSelector(
    workspace,
    (d) => d.drafts?.[channelUrl]?.replyTo
  )
  const [replyingTo, showReplyingTo] = useState<ZernoMessage | null>()
  const messagesByIdRef = useRef(new Map<string, ZernoMessage>())
  const lastOwnMessageIdRef = useRef<string | null>(null)
  const composerRef = useRef<HTMLTextAreaElement | null>(null)

  const startEditing = useCallback(
    (id: string) => {
      const message = messagesByIdRef.current.get(id)
      if (!message) return
      service.workspaces.drafts.edit({
        workspace,
        channelUrl,
        id,
        content: message.content.val,
      })
    },
    [service, workspace, channelUrl]
  )

  const stopEditing = useCallback(() => {
    service.workspaces.drafts.stopEdit({ workspace, channelUrl })
    composerRef.current?.focus()
  }, [service, workspace, channelUrl])

  const startReplying = useCallback(
    (message: ZernoMessage) => {
      service.workspaces.drafts.reply({
        workspace,
        channelUrl,
        replyTo: message.id,
      })
      composerRef.current?.focus()
    },
    [service, workspace, channelUrl]
  )

  const stopReplying = useCallback(
    () =>
      service.workspaces.drafts.reply({
        workspace,
        channelUrl,
        replyTo: undefined,
      }),
    [service, workspace, channelUrl]
  )

  const value = useMemo(
    () => ({
      channelUrl,
      editingId,
      startEditing,
      stopEditing,
      replyToId,
      replyingTo: replyToId === undefined ? undefined : replyingTo,
      showReplyingTo,
      startReplying,
      stopReplying,
      composerRef,
      messagesByIdRef,
      lastOwnMessageIdRef,
    }),
    [
      channelUrl,
      editingId,
      startEditing,
      stopEditing,
      replyToId,
      replyingTo,
      startReplying,
      stopReplying,
    ]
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
