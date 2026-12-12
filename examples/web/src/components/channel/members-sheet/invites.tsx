import { useEffect, useState } from "react"
import {
  CheckIcon,
  ClockIcon,
  CopyIcon,
  Share2Icon,
  UserCheckIcon,
} from "lucide-react"
import { toast } from "sonner"
import { useDocHandle, useDocSelector, useDocument } from "zerno-react"

import { SheetFooter } from "@/components/ui/sheet"
import { ItemDescription, ItemTitle } from "@/components/ui/item"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { QrCode } from "@/components/qr-code"
import {
  ContactLabel,
  Identifier,
  IdentifierAvatar,
} from "@/components/identifier"
import { MessageTimestamp } from "@/components/message-timestamp"
import { PowerBadge } from "@/components/member-row"
import { PowerSelect } from "@/components/power-select"
import { useAppContext } from "@/app-context"
import type { ZernoChannel } from "@/service"

import type { ViewProps } from "./index"
import { Detail, Details, List, ListButton, SheetBody } from "./layout"

// MARK: InviteStatus

function InviteStatus({ joined }: { joined?: string }) {
  if (joined) {
    return (
      <span className="flex items-center gap-1.5">
        <UserCheckIcon className="size-4 text-muted-foreground" />
        Joined
      </span>
    )
  }
  return (
    <span className="flex items-center gap-1.5">
      <ClockIcon className="size-4 text-muted-foreground" />
      Waiting
    </span>
  )
}

// MARK: InvitesView

export function InvitesView({ url, setView }: ViewProps) {
  const [channel] = useDocument<ZernoChannel>(url, { suspense: true })
  const invites = Object.entries(channel.invites ?? {}).sort(
    ([, a], [, b]) => b.created - a.created
  )

  return (
    <>
      <SheetBody>
        {invites.length === 0 && (
          <p className="text-sm text-muted-foreground">No invite links yet.</p>
        )}
        {invites.length > 0 && (
          <List>
            {invites.map(([id, invite]) => (
              <ListButton
                key={id}
                onClick={() => setView({ name: "invite", id })}
                actions={<PowerBadge power={invite.power} />}
              >
                <ItemTitle className="w-full font-normal">
                  {invite.joined ? (
                    <span className="flex min-w-0 items-center gap-1.5">
                      <UserCheckIcon className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">
                        <ContactLabel id={invite.joined} />
                      </span>
                    </span>
                  ) : (
                    <InviteStatus />
                  )}
                </ItemTitle>
                <ItemDescription>
                  <MessageTimestamp timestamp={invite.created} />
                </ItemDescription>
              </ListButton>
            ))}
          </List>
        )}
      </SheetBody>
      <SheetFooter>
        <Button onClick={() => setView({ name: "new-invite" })}>
          New link
        </Button>
      </SheetFooter>
    </>
  )
}

// MARK: NewInviteView

export function NewInviteView({ url, setView }: ViewProps) {
  const { workspace, service } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(url, { suspense: true })
  const [power, setPower] = useState<string | undefined>()
  const [creating, setCreating] = useState(false)

  const create = async () => {
    if (!power) return
    setCreating(true)
    try {
      const id = await service.workspaces.createInvite({
        workspace,
        channel,
        power,
      })
      setView({ name: "invite", id })
    } catch (e) {
      toast.error("Could not create an invite link", {
        description: (e as Error).message,
      })
      setCreating(false)
    }
  }

  return (
    <>
      <SheetBody className="gap-3">
        <Label>Power</Label>
        <PowerSelect
          url={url}
          value={power}
          onValueChange={setPower}
          forPerson
        />
      </SheetBody>
      <SheetFooter>
        <Button onClick={create} disabled={!power || creating}>
          {creating ? "Creating..." : "Create link"}
        </Button>
      </SheetFooter>
    </>
  )
}

// MARK: InviteView

export function InviteView({ url, id, setView }: ViewProps & { id: string }) {
  const { account, workspace, service } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(url, { suspense: true })
  const [doc] = useDocument<ZernoChannel>(url, { suspense: true })
  const link = useDocSelector(workspace, (d) => d.invites?.[id])
  const [revoking, setRevoking] = useState(false)
  const [copied, setCopied] = useState(false)
  const invite = doc.invites?.[id]

  // Revoked here or on another device
  useEffect(() => {
    if (!invite) setView({ name: "invites" })
  }, [invite, setView])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  if (!invite) return null

  const canRevoke = invite.creator === account || doc.owner === account

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link)
    } catch (e) {
      toast.error("Could not copy the link", {
        description: (e as Error).message,
      })
      return
    }
    setCopied(true)
  }

  const share = async (link: string) => {
    try {
      await navigator.share({ title: `Join #${doc.name}`, url: link })
    } catch (e) {
      if ((e as Error).name === "AbortError") return
      toast.error("Could not share the link", {
        description: (e as Error).message,
      })
    }
  }

  const revoke = async () => {
    setRevoking(true)
    try {
      await service.workspaces.revokeInvite({ workspace, channel, id })
    } catch (e) {
      toast.error("Could not revoke the link", {
        description: (e as Error).message,
      })
      setRevoking(false)
      return
    }
    toast.success(invite.joined ? "Removed from the list" : "Link revoked")
  }

  return (
    <>
      <SheetBody>
        {!invite.joined && link && (
          <div className="grid justify-items-center gap-3">
            <QrCode
              value={link}
              label="Invite link"
              className="aspect-square w-full max-w-64"
            />
            <div className="grid w-full grid-cols-2 gap-2">
              <Button variant="outline" size="sm" onClick={() => copy(link)}>
                {copied ? <CheckIcon /> : <CopyIcon />}
                {copied ? "Copied" : "Copy link"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => share(link)}
                disabled={!("share" in navigator)}
              >
                <Share2Icon />
                Share
              </Button>
            </div>
          </div>
        )}

        {!invite.joined && !link && (
          <p className="text-sm text-muted-foreground">
            Only the person who created it has this link.
          </p>
        )}

        <Details>
          <Detail label="Status">
            <InviteStatus joined={invite.joined} />
          </Detail>
          {invite.joined && (
            <Detail label="Joined">
              <IdentifierAvatar id={invite.joined} className="size-5" />
              <Identifier id={invite.joined} className="min-w-0" />
            </Detail>
          )}
          <Detail label="Power">
            <PowerBadge power={invite.power} />
          </Detail>
          <Detail label="Created">
            <MessageTimestamp timestamp={invite.created} />
          </Detail>
          <Detail label="Created by">
            <IdentifierAvatar id={invite.creator} className="size-5" />
            <Identifier id={invite.creator} className="min-w-0" />
          </Detail>
        </Details>
      </SheetBody>
      {canRevoke && (
        <SheetFooter>
          <Button
            variant={invite.joined ? "outline" : "destructive"}
            onClick={revoke}
            disabled={revoking}
          >
            {invite.joined ? "Remove from list" : "Revoke link"}
          </Button>
        </SheetFooter>
      )}
    </>
  )
}
