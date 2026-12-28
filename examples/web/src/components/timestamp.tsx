import { useDay } from "@/hooks/browser"
import { formatTimestamp } from "@/utilities"

export interface TimestampProps {
  timestamp: number
}

export function Timestamp({ timestamp }: TimestampProps) {
  useDay()
  const { date, time } = formatTimestamp(timestamp)

  return (
    <span className="text-xs text-muted-foreground">
      {date && `${date} `}
      {time}
    </span>
  )
}
