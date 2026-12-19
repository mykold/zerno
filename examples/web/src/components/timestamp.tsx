import { useEffect, useState } from "react"

import { formatTimestamp } from "@/utilities"

export interface TimestampProps {
  timestamp: number
}

export function Timestamp({ timestamp }: TimestampProps) {
  const [, setTick] = useState(0)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      const now = new Date()
      const midnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1
      )
      timer = setTimeout(() => {
        setTick((tick) => tick + 1)
        schedule()
      }, midnight.getTime() - now.getTime())
    }
    schedule()
    return () => clearTimeout(timer)
  }, [timestamp])

  const { date, time } = formatTimestamp(timestamp)

  return (
    <span className="text-xs text-muted-foreground">
      {date && `${date} `}
      {time}
    </span>
  )
}
