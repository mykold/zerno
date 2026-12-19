import { useMemo } from "react"
import type { Power } from "zerno-react"

import { Badge } from "@/components/ui/badge"
import { ChevronRightIcon } from "lucide-react"
import {
  AccountName,
  AccountLink,
  AccountAvatarLink,
} from "@/components/account-name"
import { AccountAvatar } from "@/components/account-avatar"
import { useAppContext } from "@/app-context"
import { OwnStatus } from "@/components/own-status"
import { AccountStatus } from "@/components/account-status"
import { useOnline } from "@/hooks/use-online"
import { openSettings } from "@/hooks/use-settings-dialog"

export interface Member {
  id: string
  power: Power
  addedBy?: string
}

/** You first, then the owner, then who is online, then by power */
export function useSortedMembers(members: Member[], owner: string): Member[] {
  const { account } = useAppContext()
  const online = useOnline()
  return useMemo(
    () =>
      [...members].sort(
        (a, b) =>
          Number(b.id === account) - Number(a.id === account) ||
          Number(b.id === owner) - Number(a.id === owner) ||
          Number(online.has(b.id)) - Number(online.has(a.id)) ||
          b.power.level - a.power.level ||
          a.id.localeCompare(b.id)
      ),
    [members, owner, account, online]
  )
}

export function PowerBadge({ power }: { power: Power | string }) {
  return <Badge variant="outline">{power.toString().toLowerCase()}</Badge>
}

export interface MemberRowProps {
  member: Member
  owner: string
  isTyping: boolean
  onClick?: () => void
}

/** Who they are and, under the name, what they show of themselves */
export function MemberRow({
  member,
  owner,
  isTyping,
  onClick,
}: MemberRowProps) {
  const { account } = useAppContext()

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
      >
        <AccountAvatar id={member.id} className="size-8" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm leading-5">
            <AccountName id={member.id} />
          </span>
          <AccountStatus id={member.id} isTyping={isTyping} />
        </span>
        <PowerBadge power={member.power} />
        <ChevronRightIcon className="size-4 text-muted-foreground" />
      </button>
    )
  }

  const isOwner = member.id === owner
  return (
    <div className="flex min-h-12 items-center gap-2.5 px-2 py-1.5">
      <span className="flex">
        <AccountAvatarLink id={member.id} className="size-8" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 gap-1 text-sm leading-5">
          <AccountLink id={member.id} className="min-w-0" />
          {member.id === account && (
            <span className="text-muted-foreground">(you)</span>
          )}
        </div>
        {member.id === account ? (
          <button
            type="button"
            className="flex max-w-full cursor-pointer rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
            onClick={() => openSettings("privacy")}
          >
            <span className="sr-only">Others see you as</span>
            <OwnStatus className="min-w-0" />
          </button>
        ) : (
          <AccountStatus id={member.id} isTyping={isTyping} />
        )}
      </div>
      {/* An owner is always an admin */}
      {isOwner && <Badge variant="secondary">owner</Badge>}
      {!isOwner && <PowerBadge power={member.power} />}
    </div>
  )
}
