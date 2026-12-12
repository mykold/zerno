import { memo } from "react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { hexToUint8Array } from "@automerge/automerge-repo-keyhive/dist/utilities.js"
import { identifierColor } from "@/utilities"

export interface IdentityAvatarProps {
  id: string
  className?: string
}

export const IdentityAvatar = memo(function IdentityAvatar({
  id,
  className,
}: IdentityAvatarProps) {
  const bytes = hexToUint8Array(id)
  const color = identifierColor(id)

  const cells = []
  for (let i = 0; i < 15; i++) {
    if (!(bytes[i % bytes.length] & 1)) continue
    const x = Math.floor(i / 5)
    const y = i % 5
    cells.push(<rect key={i} x={x} y={y} width={1} height={1} fill={color} />)
    if (x < 2) {
      cells.push(
        <rect key={i + 15} x={4 - x} y={y} width={1} height={1} fill={color} />
      )
    }
  }

  return (
    <Avatar className={className}>
      <AvatarFallback aria-hidden className="bg-muted p-[22%]">
        <svg viewBox="0 0 5 5" className="size-full" shapeRendering="crispEdges">
          {cells}
        </svg>
      </AvatarFallback>
    </Avatar>
  )
})
