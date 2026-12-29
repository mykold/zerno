import { Fragment } from "react"
import {
  BookmarkIcon,
  CircleCheckIcon,
  CopyIcon,
  DownloadIcon,
  ForwardIcon,
  InfoIcon,
  LinkIcon,
  PencilIcon,
  ReplyIcon,
  StickerIcon,
  Trash2Icon,
} from "lucide-react"
import type { AutomergeUrl } from "@automerge/automerge-repo"

import { useAppContext } from "@/app-context"
import { ActionIcon, type MenuAction } from "@/components/action-sheet"
import { Button } from "@/components/ui/button"
import { ContextMenuItem } from "@/components/ui/context-menu"
import { useDownloadFile } from "@/hooks/files"
import { useMessageSelection } from "@/hooks/message-selection"
import { canEditMessage } from "@/lib/can-edit-message"
import {
  isSticker,
  isVideo,
  isVoice,
  type ZernoMessage,
  type ZernoStickerFile,
} from "@/service"
import { cn } from "cn"
import { useChat, type Chat } from "./chat-provider"

export interface MessageAction extends MenuAction {
  isInMenuOnly?: boolean
}

// eslint-disable-next-line react-refresh/only-export-components
export function stickerAction(chat: Chat, file: ZernoStickerFile): MenuAction {
  const isMine = chat.isMySticker(file)
  return {
    label: isMine ? "Remove from my stickers" : "Add to my stickers",
    icon: StickerIcon,
    onSelect: () => chat.toggleMySticker(file),
  }
}

// eslint-disable-next-line react-refresh/only-export-components
export function useMessageActions(
  message: ZernoMessage,
  listUrl: AutomergeUrl | undefined
): MessageAction[] {
  const { account } = useAppContext()
  const chat = useChat()
  const download = useDownloadFile()
  const isOwn = message.author === account
  const isSaved = chat.isSaved(message)

  const actions: MessageAction[] = []
  if (chat.canWrite) {
    actions.push({
      label: "Reply",
      icon: ReplyIcon,
      onSelect: () => chat.reply(message),
    })
  }
  actions.push({
    label: "Forward",
    icon: ForwardIcon,
    onSelect: () => chat.forward(message),
  })
  if (chat.canSave) {
    actions.push({
      label: isSaved ? "Remove from Saved" : "Save",
      icon: BookmarkIcon,
      onSelect: () => chat.toggleSaved(message),
      isDone: isSaved,
    })
  }
  const sticker = message.files?.find(isSticker)
  if (sticker) {
    actions.push({ ...stickerAction(chat, sticker), isInMenuOnly: true })
  }
  const videos = message.files?.filter(isVideo) ?? []
  if (videos.length > 0) {
    actions.push({
      label: "Download",
      icon: DownloadIcon,
      onSelect: () => videos.forEach(download),
      isInMenuOnly: true,
    })
  }
  const detailed = message.files?.filter(
    (file) => !isSticker(file) && !isVoice(file)
  )
  if (detailed?.length) {
    actions.push({
      label: "File details",
      icon: InfoIcon,
      onSelect: () => chat.showDetails(detailed),
      isInMenuOnly: true,
    })
  }
  if (message.content.val) {
    actions.push({
      label: "Copy",
      icon: CopyIcon,
      onSelect: () => chat.copy(message),
    })
  }
  actions.push(
    {
      label: "Copy link",
      icon: LinkIcon,
      onSelect: () => chat.copyLink(message),
    },
    {
      label: "Select",
      icon: CircleCheckIcon,
      onSelect: () => chat.select(message),
      isInMenuOnly: true,
    }
  )
  if (isOwn && chat.canWrite && canEditMessage(message)) {
    actions.push({
      label: "Edit",
      icon: PencilIcon,
      onSelect: () => chat.edit(message),
    })
  }
  if (isOwn) {
    actions.push({
      label: "Delete",
      icon: Trash2Icon,
      onSelect: () => chat.remove(message, listUrl!),
      variant: "destructive",
      disabled: !listUrl,
    })
  }
  return actions
}

const messageActionsClass =
  "pointer-events-none absolute top-0 left-full z-10 mt-0.5 ml-1 flex items-center gap-0.5 opacity-0 transition-opacity duration-100 group-hover/row:pointer-events-auto group-hover/row:opacity-100 has-focus-visible:pointer-events-auto has-focus-visible:opacity-100 @max-[54rem]/list:-top-4 @max-[54rem]/list:left-2 @max-[54rem]/list:mt-0 @max-[54rem]/list:ml-0 @max-[54rem]/list:rounded-md @max-[54rem]/list:border @max-[54rem]/list:bg-popover @max-[54rem]/list:shadow-sm"

interface MessageActionsProps {
  actions: MessageAction[]
}

export function MessageActionButtons({
  actions,
  children,
}: MessageActionsProps & { children?: React.ReactNode }) {
  const { isSelecting } = useMessageSelection()
  if (isSelecting) return null

  const buttons = actions.filter((action) => !action.isInMenuOnly)
  return (
    <div className={messageActionsClass}>
      {children}
      {buttons.map((action) => (
        <Fragment key={action.label}>
          {action.variant === "destructive" && (
            <span className="mx-1.5 h-4 w-px bg-border" />
          )}
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={action.label}
            onClick={action.onSelect}
            disabled={action.disabled}
            className={cn(
              "hint text-muted-foreground",
              action.variant === "destructive" && "hover:text-destructive"
            )}
          >
            <ActionIcon action={action} />
          </Button>
        </Fragment>
      ))}
    </div>
  )
}

export function MessageActionMenuItems({ actions }: MessageActionsProps) {
  return actions.map((action) => (
    <ContextMenuItem
      key={action.label}
      onSelect={action.onSelect}
      variant={action.variant}
      disabled={action.disabled}
    >
      <ActionIcon action={action} />
      {action.label}
    </ContextMenuItem>
  ))
}
