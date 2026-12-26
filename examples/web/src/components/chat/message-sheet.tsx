import { SmilePlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Emoji } from "@/components/emoji"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { cn } from "cn"
import { ActionIcon, type MessageAction } from "./actions"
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
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="bottom"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        className="gap-1 rounded-t-xl p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <SheetTitle className="sr-only">Message</SheetTitle>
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
        {actions.map((action) => (
          <Button
            key={action.label}
            variant="ghost"
            disabled={action.disabled}
            onClick={() => {
              setOpen(false)
              action.onSelect()
            }}
            className={cn(
              "h-11 justify-start gap-3 px-3 text-base [&_svg:not([class*='size-'])]:size-5",
              action.variant === "destructive" &&
                "text-destructive hover:text-destructive"
            )}
          >
            <ActionIcon action={action} />
            {action.label}
          </Button>
        ))}
      </SheetContent>
    </Sheet>
  )
}
