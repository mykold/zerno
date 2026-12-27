import { useMinute } from "@/hooks/browser"
import { formatAgo, formatDateTime } from "@/utilities"

export interface TimeAgoProps {
  at: number /* ms */
  className?: string
}

/** How long ago it was, also while it stays on the screen. Pointing tells when */
export function TimeAgo({ at, className }: TimeAgoProps) {
  useMinute()
  return (
    <time
      dateTime={new Date(at).toISOString()}
      title={formatDateTime(at)}
      className={className}
    >
      {formatAgo(at)}
    </time>
  )
}
