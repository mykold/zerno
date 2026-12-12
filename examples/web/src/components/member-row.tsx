import { useMemo } from "react"
import type { Power } from "zerno-react"

import { Badge } from "@/components/ui/badge"
import { ChevronRightIcon } from "lucide-react"
import {
  ContactLabel,
  Identifier,
  IdentifierAvatar,
} from "@/components/identifier"
import { IdentityAvatar } from "@/components/identity-avatar"
import { useAppContext } from "@/app-context"

export interface Member {
  id: string
  power: Power
  addedBy?: string
}

/** You first, then the owner, then by power */
export function useSortedMembers(members: Member[], owner: string): Member[] {
  const { account } = useAppContext()
  return useMemo(
    () =>
      [...members].sort(
        (a, b) =>
          Number(b.id === account) - Number(a.id === account) ||
          Number(b.id === owner) - Number(a.id === owner) ||
          b.power.level - a.power.level ||
          a.id.localeCompare(b.id)
      ),
    [members, owner, account]
  )
}

export function PowerBadge({ power }: { power: Power | string }) {
  return <Badge variant="outline">{power.toString().toLowerCase()}</Badge>
}

export function MemberRow({
  member,
  owner,
  onClick,
}: {
  member: Member
  owner: string
  onClick?: () => void
}) {
  const { account } = useAppContext()
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
      >
        <IdentityAvatar id={member.id} className="size-6" />
        <span className="min-w-0 flex-1 truncate text-sm">
          <ContactLabel id={member.id} />
        </span>
        <PowerBadge power={member.power} />
        <ChevronRightIcon className="size-4 text-muted-foreground" />
      </button>
    )
  }
  return (
    <div className="flex items-center gap-2 px-2 py-1.5">
      <IdentifierAvatar id={member.id} className="size-6" />
      <span className="flex min-w-0 flex-1 gap-1 text-sm font-normal">
        <Identifier id={member.id} className="min-w-0" />
        {member.id === account && (
          <span className="text-muted-foreground">(you)</span>
        )}
      </span>
      {member.id === owner && <Badge variant="secondary">owner</Badge>}
      <PowerBadge power={member.power} />
    </div>
  )
}
