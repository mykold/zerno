import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import { useDocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { showUndoToast } from "@/components/app-toast"
import { useCanWrite, useSavedUrl } from "@/hooks/channels"
import { FilesChannelContext } from "@/hooks/files"
import { useMessageEditing } from "@/hooks/message-editing"
import { useCopyMessages, useMessageSelection } from "@/hooks/message-selection"
import { originalId, useSavedMessages, useSaveMessages } from "@/hooks/messages"
import { useMyStickers, useToggleMySticker } from "@/hooks/stickers"
import { channelLink } from "@/lib/channel-link"
import type {
  ZernoChannel,
  ZernoFile,
  ZernoMessage,
  ZernoStickerFile,
} from "@/service"
import {
  DeleteMessageDialog,
  type MessageToDelete,
} from "./delete-message-dialog"
import { FileDetailsDialog } from "./file-details"
import { ForwardDialog } from "./forward-dialog"

/**
 * What you can do with a message of the open channel. The same object while
 * messages come, or every one on the screen would render again
 */
export interface Chat {
  canWrite: boolean
  /** Not in Saved itself */
  canSave: boolean
  isSaved: (message: ZernoMessage) => boolean
  reply: (message: ZernoMessage) => void
  forward: (message: ZernoMessage) => void
  toggleSaved: (message: ZernoMessage) => void
  isMySticker: (file: ZernoStickerFile) => boolean
  toggleMySticker: (file: ZernoStickerFile) => void
  copy: (message: ZernoMessage) => void
  copyLink: (message: ZernoMessage) => void
  select: (message: ZernoMessage) => void
  edit: (message: ZernoMessage) => void
  /** Asks first */
  remove: (message: ZernoMessage, listUrl: AutomergeUrl) => void
  react: (message: ZernoMessage, emoji: string) => void
  vote: (message: ZernoMessage, option: number) => void
  jumpTo: (id: string) => void
  showDetails: (files: ZernoFile[]) => void
}

const ChatContext = createContext<Chat | null>(null)

export interface ChatProviderProps {
  channelUrl: AutomergeUrl
  /** Has to stay the same function */
  jumpTo: (id: string) => void
  children: React.ReactNode
}

export function ChatProvider({
  channelUrl,
  jumpTo,
  children,
}: ChatProviderProps) {
  const { service, account } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(channelUrl, { suspense: true })
  const canWrite = useCanWrite(channelUrl)
  const { startReplying, startEditing } = useMessageEditing()
  const { forward: startForwarding, toggle } = useMessageSelection()
  const copyMessages = useCopyMessages()

  const canSave = useSavedUrl() !== channelUrl
  const saved = useSavedMessages()
  const saveMessages = useSaveMessages(channelUrl)
  // Undo comes later, when it is no longer among the saved ones
  const saveRef = useRef(saveMessages)
  useEffect(() => {
    saveRef.current = saveMessages
  })
  const toggleSaved = useCallback(
    async (message: ZernoMessage) => {
      const copy = saved.get(originalId(message))
      if (!copy) {
        await saveMessages([message])
        return
      }
      try {
        await service.messages.delete({ listUrl: copy.listUrl, id: copy.id })
      } catch (e) {
        const description = (e as Error).message
        toast.error("Could not remove it from Saved", { description })
        return
      }
      showUndoToast({
        title: "Removed from Saved",
        onUndo: () => saveRef.current([message]),
      })
    },
    [service, saved, saveMessages]
  )

  const myStickers = useMyStickers()
  const toggleMySticker = useToggleMySticker()

  const copyLink = useCallback(
    async (message: ZernoMessage) => {
      const link = channelLink({ channelUrl, messageId: message.id })
      try {
        await navigator.clipboard.writeText(link)
      } catch (e) {
        const description = (e as Error).message
        toast.error("Could not copy the link", { description })
        return
      }
      toast.success("Link copied")
    },
    [channelUrl]
  )

  const react = useCallback(
    async (message: ZernoMessage, emoji: string) => {
      try {
        await service.messages.toggleReaction({
          channel,
          message,
          emoji,
          author: account,
        })
      } catch (e) {
        const description = (e as Error).message
        toast.error("Could not react", { description })
      }
    },
    [service, channel, account]
  )

  const vote = useCallback(
    async (message: ZernoMessage, option: number) => {
      try {
        await service.messages.toggleVote({
          channel,
          message,
          option,
          author: account,
        })
      } catch (e) {
        const description = (e as Error).message
        toast.error("Could not vote", { description })
      }
    },
    [service, channel, account]
  )

  const [removing, setRemoving] = useState<MessageToDelete>()
  const [detailed, setDetailed] = useState<ZernoFile[]>()

  const chat = useMemo<Chat>(
    () => ({
      canWrite,
      canSave,
      isSaved: (message) => saved.has(originalId(message)),
      reply: startReplying,
      forward: (message) => startForwarding([message]),
      toggleSaved,
      isMySticker: ({ sticker }) =>
        myStickers.some((mine) => mine.sticker === sticker),
      toggleMySticker,
      copy: (message) => copyMessages([message]),
      copyLink,
      select: (message) => toggle(message.id),
      edit: (message) => startEditing(message.id),
      remove: (message, listUrl) => setRemoving({ id: message.id, listUrl }),
      react,
      vote,
      jumpTo,
      showDetails: setDetailed,
    }),
    [
      canWrite,
      canSave,
      saved,
      startReplying,
      startForwarding,
      toggleSaved,
      myStickers,
      toggleMySticker,
      copyMessages,
      copyLink,
      toggle,
      startEditing,
      react,
      vote,
      jumpTo,
    ]
  )

  return (
    <ChatContext.Provider value={chat}>
      <FilesChannelContext.Provider value={channel}>
        {children}
      </FilesChannelContext.Provider>
      <ForwardDialog fromUrl={channelUrl} />
      <DeleteMessageDialog
        message={removing}
        onClose={() => setRemoving(undefined)}
      />
      <FileDetailsDialog
        files={detailed}
        onClose={() => setDetailed(undefined)}
      />
    </ChatContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useChat() {
  const context = useContext(ChatContext)
  if (!context) throw new Error("useChat must be used within a ChatProvider")
  return context
}
