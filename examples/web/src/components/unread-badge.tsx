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
          ? "bg-red-500 text-white"
          : "bg-sidebar-accent text-sidebar-foreground"
      )}
    >
      {isMentioned && "@"}
      {count > 99 ? 99 : count}
      {(count > 99 || hasMore) && "+"}
    </span>
  )
}
