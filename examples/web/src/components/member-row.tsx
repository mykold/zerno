import { useMemo } from "react"
import type { Power } from "zerno-react"

import { Badge } from "@/components/ui/badge"
import { Identifier, IdentifierAvatar } from "@/components/identifier"
import { useAppContext } from "@/app-context"

export interface Member {
  id: string
  power: Power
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
}: {
  member: Member
  owner: string
}) {
  const { account } = useAppContext()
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
