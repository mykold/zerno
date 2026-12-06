import { SmilePlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Emoji } from "@/components/emoji"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { readRecentEmoji, rememberRecentEmoji } from "@/lib/recent-emoji"
import { cn } from "cn"
import type { MessageAction } from "./actions"
import { EmojiPopover } from "./emoji-popover"

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"]

export interface MessageSheetProps {
  open: boolean
  setOpen: (open: boolean) => void
  actions: MessageAction[]
  canReact: boolean
  onReact: (emoji: string) => void
}

/** The message menu on touch, out from under the finger */
export function MessageSheet({
  open,
  setOpen,
  actions,
  canReact,
  onReact,
}: MessageSheetProps) {
  const quick = [...new Set([...readRecentEmoji(), ...QUICK_REACTIONS])]

  const react = (emoji: string) => {
    onReact(emoji)
    setOpen(false)
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        // A focus ring on the first emoji, and the keyboard on close
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        className="gap-1 rounded-t-xl p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <SheetTitle className="sr-only">Message</SheetTitle>
        {canReact && (
          <div className="mb-1 flex justify-between border-b pb-2">
            {quick.slice(0, QUICK_REACTIONS.length).map((emoji) => (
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
                <Emoji emoji={emoji} className="size-7" />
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
        {actions.map(({ label, icon: Icon, onSelect, variant, disabled }) => (
          <Button
            key={label}
            variant="ghost"
            disabled={disabled}
            onClick={() => {
              setOpen(false)
              onSelect()
            }}
            className={cn(
              "h-11 justify-start gap-3 px-3 text-base [&_svg:not([class*='size-'])]:size-5",
              variant === "destructive" &&
                "text-destructive hover:text-destructive"
            )}
          >
            <Icon strokeWidth={1.5} />
            {label}
          </Button>
        ))}
      </SheetContent>
    </Sheet>
  )
}
