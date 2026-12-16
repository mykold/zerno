import { formatSize } from "@/utilities"
import { cn } from "cn"

export interface SizeProps {
  bytes: number
  className?: string
}

export function Size({ bytes, className }: SizeProps) {
  return (
    <span className={cn("shrink-0 font-mono tabular-nums", className)}>
      {formatSize(bytes)}
    </span>
  )
}

/** Fills its parent: solid for what is in use, stripes for the rest */
export function SpaceFill({ used, size }: { used: number; size: number }) {
  return (
    <span className="absolute inset-0 bg-stripes">
      <span
        className="absolute inset-y-0 left-0 bg-data"
        style={{ width: `${(used / size) * 100}%` }}
      />
    </span>
  )
}

export interface SpaceBarProps {
  used: number
  size: number
  total: number
}

/** The same fill as a bar, as long as its share of `total` */
export function SpaceBar({ used, size, total }: SpaceBarProps) {
  return (
    <span className="block h-1.5 rounded-[2px] bg-foreground/5">
      <span
        className="relative block h-full min-w-1 overflow-hidden rounded-[2px] bg-foreground/10"
        style={{ width: `${(size / total) * 100}%` }}
      >
        <SpaceFill used={used} size={size} />
      </span>
    </span>
  )
}

export function SpaceMark({ isUsed }: { isUsed: boolean }) {
  return (
    <span className="relative block h-3 w-4 shrink-0 overflow-hidden rounded-[3px] bg-foreground/10">
      <SpaceFill used={isUsed ? 1 : 0} size={1} />
    </span>
  )
}

export function SpaceLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <li className="flex items-center gap-1.5">
        <SpaceMark isUsed />
        In use
      </li>
      <li className="flex items-center gap-1.5">
        <SpaceMark isUsed={false} />
        History, deleted and encryption
      </li>
    </ul>
  )
}
