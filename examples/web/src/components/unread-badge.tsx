import type { NoteNews } from "@/hooks/notes"
import { cn } from "cn"

export interface UnreadBadgeProps {
  count: number
  hasMore: boolean
  isMentioned: boolean
}

export function UnreadBadge({ count, hasMore, isMentioned }: UnreadBadgeProps) {
  return (
    <span
      aria-label={`${count}${hasMore ? "+" : ""} unread`}
      className={cn(
        "flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-xs font-medium tabular-nums",
        isMentioned
          ? "bg-unread text-unread-foreground"
          : "bg-foreground/15 text-foreground"
      )}
    >
      {isMentioned && "@"}
      {count > 99 ? 99 : count}
      {(count > 99 || hasMore) && "+"}
    </span>
  )
}

/** The same mark for a note, which has nothing to count */
export function NewsBadge({ news }: { news: NoteNews }) {
  return (
    <span
      role="img"
      aria-label={news}
      title={news}
      className="size-2 shrink-0 rounded-full bg-foreground"
    />
  )
}
