import { SmilePlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ContextMenuItem } from "@/components/ui/context-menu"
import { Emoji } from "@/components/emoji"
import type { Reaction } from "@/hooks/use-reactions"
import { useRecentEmoji } from "@/hooks/use-recent-emoji"
import { cn } from "cn"
import { EmojiPopover } from "./emoji-popover"

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"]

/** Recent emoji first, topped up with common ones */
// eslint-disable-next-line react-refresh/only-export-components
export function useQuickReactions(): [string[], (emoji: string) => void] {
  const [recentEmoji, rememberRecentEmoji] = useRecentEmoji()
  const quick = [...new Set([...recentEmoji, ...QUICK_REACTIONS])]
  return [quick.slice(0, QUICK_REACTIONS.length), rememberRecentEmoji]
}

/** The quick reactions as one row of a context menu */
export function QuickReactionItems({
  onReact,
}: {
  onReact: (emoji: string) => void
}) {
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
            onReact(emoji)
          }}
        >
          <Emoji emoji={emoji} className="size-5" />
        </ContextMenuItem>
      ))}
    </div>
  )
}

export function ReactionPicker({
  onReact,
}: {
  onReact: (emoji: string) => void
}) {
  return (
    <EmojiPopover onPick={onReact} closeOnPick>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="React"
        className="text-muted-foreground"
      >
        <SmilePlusIcon strokeWidth={1.5} />
      </Button>
    </EmojiPopover>
  )
}

export function Reactions({
  reactions,
  myId,
  canWrite,
  onReact,
}: {
  reactions: Reaction[]
  myId: string
  canWrite: boolean
  onReact: (emoji: string) => void
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {reactions.map(({ emoji, authors }) => {
        const isMine = authors.includes(myId)
        return (
          <Button
            key={emoji}
            variant="outline"
            size="xs"
            aria-pressed={isMine}
            aria-label={`${emoji} ${authors.length}`}
            disabled={!canWrite}
            onClick={() => onReact(emoji)}
            className={cn(
              "rounded-full disabled:opacity-100",
              isMine &&
                "border-blue-500/40 bg-blue-500/15 dark:border-blue-400/40 dark:bg-blue-400/15"
            )}
          >
            <Emoji emoji={emoji} className="size-4" />
            <span className="tabular-nums">{authors.length}</span>
          </Button>
        )
      })}
    </div>
  )
}
