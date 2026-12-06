import { SmilePlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Emoji } from "@/components/emoji"
import type { Reaction } from "@/hooks/use-reactions"
import { cn } from "cn"
import { EmojiPopover } from "./emoji-popover"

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
