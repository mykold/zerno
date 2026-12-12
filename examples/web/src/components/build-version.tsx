import { cn } from "cn"

import { formatDate } from "@/utilities"

export function BuildVersion({ className }: { className?: string }) {
  return (
    <p className={cn("text-xs text-muted-foreground select-text", className)}>
      Version {import.meta.env.BUILD_VERSION},{" "}
      {formatDate(import.meta.env.BUILD_DATE)}
    </p>
  )
}
