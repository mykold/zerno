import { SmilePlusIcon } from "lucide-react"

import { useAppContext } from "@/app-context"
import { Button } from "@/components/ui/button"
import { ContextMenuItem } from "@/components/ui/context-menu"
import { Emoji } from "@/components/emoji"
import { type Reaction, useQuickReactions } from "@/hooks/reactions"
import type { ZernoMessage } from "@/service"
import { cn } from "cn"
import { useChat } from "./chat-provider"
import { EmojiPopover } from "./emoji-popover"

/** The quick reactions as one row of a context menu */
export function QuickReactionItems({ message }: { message: ZernoMessage }) {
  const { react } = useChat()
  const [quick, remember] = useQuickReactions()
  return (
    <div className="flex gap-0.5">
      {quick.map((emoji) => (
        <ContextMenuItem
          key={emoji}
          aria-label={emoji}
          className="size-8 justify-center p-0"
          onSelect={() => {
            remember(emoji)
            react(message, emoji)
          }}
        >
          <Emoji emoji={emoji} className="text-[1.25rem]" />
        </ContextMenuItem>
      ))}
    </div>
  )
}

export function ReactionPicker({ message }: { message: ZernoMessage }) {
  const { react } = useChat()
  return (
    <EmojiPopover onPick={(emoji) => react(message, emoji)} closeOnPick>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="React"
        className="hint text-muted-foreground"
      >
        <SmilePlusIcon strokeWidth={1.5} />
      </Button>
    </EmojiPopover>
  )
}

export interface ReactionsProps {
  message: ZernoMessage
  reactions: Reaction[]
}

export function Reactions({ message, reactions }: ReactionsProps) {
  const { account } = useAppContext()
  const { canWrite, react } = useChat()
  if (reactions.length === 0) return null

  return (
    <div className="flex flex-wrap gap-1">
      {reactions.map(({ emoji, authors }) => {
        const isMine = authors.includes(account)
        return (
          <Button
            key={emoji}
            variant="outline"
            size="xs"
            aria-pressed={isMine}
            aria-label={`${emoji} ${authors.length}`}
            disabled={!canWrite}
            onClick={() => react(message, emoji)}
            className={cn(
              "rounded-full disabled:opacity-100",
              isMine &&
                "border-blue-500/40 bg-blue-500/15 dark:border-blue-400/40 dark:bg-blue-400/15"
            )}
          >
            <Emoji emoji={emoji} className="text-[1rem]" />
            <span className="tabular-nums">{authors.length}</span>
          </Button>
        )
      })}
    </div>
  )
}
