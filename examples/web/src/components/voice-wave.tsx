import { cn } from "cn"

export interface VoiceWaveProps {
  /** From 0 to 1 */
  bars: number[]
  /** How many of them are heard already */
  heardCount?: number
}

export function VoiceWave({ bars, heardCount = 0 }: VoiceWaveProps) {
  return (
    <span aria-hidden className="@container block">
      <span className="flex h-7 items-center gap-0.5">
        {bars.map((bar, i) => (
          <span
            key={i}
            style={{ height: `${Math.max(bar * 100, 10)}%` }}
            className={cn(
              // The gaps alone would fill a narrow one
              "min-w-0 flex-1 rounded-full @max-[8rem]:even:hidden",
              i < heardCount ? "bg-foreground" : "bg-foreground/25"
            )}
          />
        ))}
      </span>
    </span>
  )
}
