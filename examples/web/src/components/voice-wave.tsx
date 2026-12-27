import { cn } from "cn"

export interface VoiceWaveProps {
  /** From 0 to 1 */
  bars: number[]
  /** How many of them are heard already */
  heardCount?: number
}

export function VoiceWave({ bars, heardCount = 0 }: VoiceWaveProps) {
  return (
    <span aria-hidden className="flex h-7 items-center gap-0.5">
      {bars.map((bar, i) => (
        <span
          key={i}
          style={{ height: `${Math.max(bar * 100, 10)}%` }}
          className={cn(
            "min-w-0 flex-1 rounded-full",
            i < heardCount ? "bg-foreground" : "bg-foreground/25"
          )}
        />
      ))}
    </span>
  )
}
