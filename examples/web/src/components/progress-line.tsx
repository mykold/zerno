import { cn } from "cn"

export interface ProgressLineProps {
  label: string
  /** From 0 to 1 */
  part: number
  className?: string
}

/** Fills from left to right */
export function ProgressLine({ label, part, className }: ProgressLineProps) {
  const percent = Math.round(part * 100)
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      className={cn(
        "block h-1 overflow-hidden rounded-full bg-foreground/15",
        className
      )}
    >
      <span
        className="block h-full rounded-full bg-foreground/70 transition-[width] duration-300"
        style={{ width: `${percent}%` }}
      />
    </span>
  )
}
