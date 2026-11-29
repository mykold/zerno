import { lazy, Suspense, useState } from "react"
import { SmilePlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { Reaction } from "@/hooks/use-reactions"
import { cn } from "cn"

const EmojiPicker = lazy(() => import("./emoji-picker"))

export function ReactionPicker({
  onReact,
}: {
  onReact: (emoji: string) => void
}) {
  const [open, setOpen] = useState(false)
  const pick = (emoji: string) => {
    onReact(emoji)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="React"
          className="text-muted-foreground"
        >
          <SmilePlusIcon strokeWidth={1.5} />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        // Scaling re-rasterizes every emoji glyph on each frame
        className="w-auto p-2 data-[side=top]:slide-in-from-bottom-0 data-open:zoom-in-100 data-closed:zoom-out-100"
      >
        <Suspense fallback={<div className="h-84 w-72" />}>
          <EmojiPicker onPick={pick} />
        </Suspense>
      </PopoverContent>
    </Popover>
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
                "border-primary bg-primary/10 dark:border-primary dark:bg-primary/15"
            )}
          >
            {emoji}
            <span className="tabular-nums">{authors.length}</span>
          </Button>
        )
      })}
    </div>
  )
}
