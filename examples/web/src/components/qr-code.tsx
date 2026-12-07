import { useMemo } from "react"
import { cn } from "cn"
import { encode } from "uqr"

export interface QrCodeProps {
  value: string
  label: string
  className?: string
}

// Always dark on white: not every camera reads an inverted code
export function QrCode({ value, label, className }: QrCodeProps) {
  const { size, path } = useMemo(() => {
    const { size, data } = encode(value, { border: 0 })
    let path = ""
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (data[y]![x]) path += `M${x} ${y}h1v1h-1z`
      }
    }
    return { size, path }
  }, [value])

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`-4 -4 ${size + 8} ${size + 8}`}
      shapeRendering="crispEdges"
      className={cn("rounded-lg bg-white", className)}
    >
      <path d={path} fill="black" />
    </svg>
  )
}
