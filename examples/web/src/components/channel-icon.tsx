import { lazy, Suspense } from "react"
import { HashIcon, type LucideProps } from "lucide-react"

import { cn } from "cn"

// All the icons are one file, loaded with the first channel that has one
const LucideIcon = lazy(() =>
  import("./lucide-icon").catch((e) => {
    console.error(e)
    return { default: (props: LucideProps) => <HashIcon {...props} /> }
  })
)

export interface ChannelIconProps {
  icon: string | undefined
  className?: string
}

export function ChannelIcon({ icon, className }: ChannelIconProps) {
  if (!icon) return <HashIcon className={className} />
  return (
    <Suspense fallback={<span className={cn("size-4 shrink-0", className)} />}>
      <LucideIcon name={icon} className={className} />
    </Suspense>
  )
}
