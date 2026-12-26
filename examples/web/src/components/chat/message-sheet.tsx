import { SmilePlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Emoji } from "@/components/emoji"
import { ActionSheet } from "@/components/action-sheet"
import type { MessageAction } from "./actions"
import { EmojiPopover } from "./emoji-popover"
import { useQuickReactions } from "@/hooks/reactions"
import type { ZernoMessage } from "@/service"
import { useChat } from "./chat-provider"

export interface MessageSheetProps {
  message: ZernoMessage
  actions: MessageAction[]
  open: boolean
  setOpen: (open: boolean) => void
}

/** The menu of a message on a phone */
export function MessageSheet({
  message,
  actions,
  open,
  setOpen,
}: MessageSheetProps) {
  const chat = useChat()
  const [quick, rememberRecentEmoji] = useQuickReactions()

  const react = (emoji: string) => {
    chat.react(message, emoji)
    setOpen(false)
  }

  return (
    <ActionSheet
      title="Message"
      actions={actions}
      open={open}
      setOpen={setOpen}
    >
      {chat.canWrite && (
        <div className="mb-1 flex justify-between border-b pr-10 pb-2">
          {quick.map((emoji) => (
            <Button
              key={emoji}
              variant="ghost"
              aria-label={emoji}
              onClick={() => {
                rememberRecentEmoji(emoji)
                react(emoji)
              }}
              className="size-10 rounded-full"
            >
              <Emoji emoji={emoji} className="text-[1.75rem]" />
            </Button>
          ))}
          <EmojiPopover onPick={react} closeOnPick>
            <Button
              variant="ghost"
              aria-label="More reactions"
              className="size-10 rounded-full text-muted-foreground"
            >
              <SmilePlusIcon className="size-6" strokeWidth={1.5} />
            </Button>
          </EmojiPopover>
        </div>
      )}
    </ActionSheet>
  )
}
