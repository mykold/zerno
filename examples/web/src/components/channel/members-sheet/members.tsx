import { ContactIcon, KeyRoundIcon, LinkIcon } from "lucide-react"
import { Power, useDocument, useGroupMembers, usePower } from "zerno-react"

import { SheetFooter } from "@/components/ui/sheet"
import { ItemTitle } from "@/components/ui/item"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { MemberRow, useSortedMembers } from "@/components/member-row"
import type { ZernoChannel } from "@/service"

import type { ViewProps } from "./index"
import { List, ListButton, SheetBody } from "./layout"
import { useCanManage } from "./member"

// MARK: MembersView

export function MembersView({ url, setView }: ViewProps) {
  const [channel] = useDocument<ZernoChannel>(url, { suspense: true })
  const members = useSortedMembers(
    useGroupMembers(channel.group),
    channel.owner
  )
  const canGrant = usePower(url)?.atLeast(Power.edit()) ?? false
  const canManage = useCanManage(url)

  let waiting = 0
  for (const invite of Object.values(channel.invites ?? {})) {
    if (!invite.joined) waiting++
  }

  return (
    <>
      <SheetBody>
        {canGrant && (
          <List>
            <ListButton
              icon={<LinkIcon />}
              onClick={() => setView({ name: "invites" })}
              actions={
                waiting > 0 && (
                  <Badge variant="secondary">{waiting} waiting</Badge>
                )
              }
            >
              <ItemTitle className="font-normal">Invite links</ItemTitle>
            </ListButton>
            <ListButton
              icon={<KeyRoundIcon />}
              onClick={() => setView({ name: "add-by-code" })}
            >
              <ItemTitle className="font-normal">Add by account code</ItemTitle>
            </ListButton>
            <ListButton
              icon={<ContactIcon />}
              onClick={() => setView({ name: "add-from-contacts" })}
            >
              <ItemTitle className="font-normal">Add from contacts</ItemTitle>
            </ListButton>
          </List>
        )}

        <section
          className="-mx-2 flex min-w-0 flex-col gap-1"
          aria-label="Members"
        >
          <h3 className="px-2 text-xs text-muted-foreground">
            {members.length} {members.length === 1 ? "member" : "members"}
          </h3>
          {members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              owner={channel.owner}
              onClick={
                canManage(member)
                  ? () => setView({ name: "member", id: member.id })
                  : undefined
              }
            />
          ))}
        </section>
      </SheetBody>
      {canGrant && (
        <SheetFooter>
          <Button onClick={() => setView({ name: "new-invite" })}>
            Invite
          </Button>
        </SheetFooter>
      )}
    </>
  )
}
