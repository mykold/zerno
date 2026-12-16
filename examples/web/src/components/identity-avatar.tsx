import { memo } from "react"

import { Avatar, AvatarBadge, AvatarFallback } from "@/components/ui/avatar"
import { fromHex } from "zerno-react"
import { useProfile } from "@/hooks/use-profiles"
import { fileUrl } from "@/lib/file-url"
import type { ZernoAvatar } from "@/service"
import { identifierColor } from "@/utilities"

export interface IdentityAvatarProps {
  id: string
  className?: string
  /** Adds the mark of someone online, say it in words too */
  isOnline?: boolean
}

export const IdentityAvatar = memo(function IdentityAvatar({
  id,
  className,
  isOnline,
}: IdentityAvatarProps) {
  const avatar = useProfile(id)?.avatar
  return (
    <Avatar className={className}>
      {avatar ? (
        // The ids are theirs to choose, so one could repeat another's
        <AvatarPhoto avatar={avatar} owner={id} />
      ) : (
        <IdenticonImage id={id} />
      )}
      {isOnline && <AvatarBadge aria-hidden className="size-2 bg-online" />}
    </Avatar>
  )
})

export function AvatarPhoto({
  avatar,
  owner = "draft",
}: {
  avatar: ZernoAvatar
  owner?: string
}) {
  return (
    <img
      src={fileUrl(`${owner}/${avatar.id}`, [avatar.bytes], avatar.type)}
      alt=""
      draggable={false}
      className="size-full rounded-full object-cover"
    />
  )
}

/** The avatar of someone without a photo */
export function Identicon({ id, className }: IdentityAvatarProps) {
  return (
    <Avatar className={className}>
      <IdenticonImage id={id} />
    </Avatar>
  )
}

function IdenticonImage({ id }: { id: string }) {
  const bytes = fromHex(id)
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
    <AvatarFallback aria-hidden className="bg-muted p-[22%]">
      <svg viewBox="0 0 5 5" className="size-full" shapeRendering="crispEdges">
        {cells}
      </svg>
    </AvatarFallback>
  )
}
