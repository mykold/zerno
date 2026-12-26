import { useEffect, useState } from "react"
import {
  CheckIcon,
  ClockIcon,
  CopyIcon,
  Share2Icon,
  TimerOffIcon,
  Trash2Icon,
  UnlinkIcon,
  UserCheckIcon,
} from "lucide-react"
import { toast } from "sonner"
import { useDocHandle, useDocSelector, type DocHandle } from "zerno-react"

import { ItemDescription, ItemTitle } from "@/components/ui/item"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCopied } from "@/hooks/browser"
import { QrCode } from "@/components/qr-code"
import {
  AccountName,
  AccountLink,
  AccountAvatarLink,
} from "@/components/account-name"
import { Timestamp } from "@/components/timestamp"
import { PowerBadge } from "@/components/member-row"
import { PowerSelect } from "@/components/power-select"
import { useAppContext } from "@/app-context"
import { usePickedPower } from "@/hooks/channels"
import { askToNotify, notifyPermission } from "@/hooks/notifications"
import { hasExpired } from "@/lib/invite-link"
import type { ZernoChannel, ZernoInvite } from "@/service"

import type { ViewProps } from "./index"
import {
  Detail,
  Details,
  List,
  ListButton,
  PaneBody,
  PaneFooter,
} from "./layout"

const HOUR = 60 * 60 * 1000 /* ms */

const LIFETIMES = [
  { value: "never", label: "Never", ms: 0 },
  { value: "hour", label: "1 hour", ms: HOUR },
  { value: "day", label: "1 day", ms: 24 * HOUR },
  { value: "week", label: "7 days", ms: 7 * 24 * HOUR },
]

function isPendingInviteExpired(invite: ZernoInvite): boolean {
  if (invite.joined) return false
  return hasExpired(invite)
}

// MARK: InviteStatus

function InviteStatus({ invite }: { invite: ZernoInvite }) {
  if (invite.joined) {
    return (
      <span className="flex items-center gap-1.5">
        <UserCheckIcon className="size-4 text-muted-foreground" />
        Joined
      </span>
    )
  }
  if (isPendingInviteExpired(invite)) {
    return (
      <span className="flex items-center gap-1.5">
        <TimerOffIcon className="size-4 text-muted-foreground" />
        Expired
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

export function InvitesView({ invites, setView }: ViewProps) {
  const newest = Object.entries(invites).sort(
    ([, a], [, b]) => b.created - a.created
  )

  return (
    <>
      <PaneBody>
        {newest.length === 0 && (
          <p className="text-sm text-muted-foreground">No invite links yet.</p>
        )}
        {newest.length > 0 && (
          <List>
            {newest.map(([id, invite]) => (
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
                        <AccountName id={invite.joined} />
                      </span>
                    </span>
                  ) : (
                    <InviteStatus invite={invite} />
                  )}
                </ItemTitle>
                <ItemDescription className="truncate">
                  {invite.note ?? <Timestamp timestamp={invite.created} />}
                </ItemDescription>
              </ListButton>
            ))}
          </List>
        )}
      </PaneBody>
      <PaneFooter>
        <Button onClick={() => setView({ name: "new-invite" })}>
          New link
        </Button>
      </PaneFooter>
    </>
  )
}

// MARK: NewInviteView

export function NewInviteView({ channelUrl, setView }: ViewProps) {
  const { workspace, service } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(channelUrl, { suspense: true })
  const [power, setPower] = usePickedPower(channelUrl, { withoutAdmin: true })
  const [lifetime, setLifetime] = useState("week")
  const [note, setNote] = useState("")
  const [creating, setCreating] = useState(false)

  const create = async () => {
    if (!power) return
    setCreating(true)
    // Asked here, so it shows up when someone joins while the tab is hidden
    if (notifyPermission() === "default") askToNotify()
    const ms = LIFETIMES.find((l) => l.value === lifetime)!.ms
    try {
      const id = await service.channels.createInvite({
        workspace,
        channel,
        power,
        note,
        expires: ms ? Date.now() + ms : undefined,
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
      <PaneBody>
        <div className="grid gap-2">
          <Label>Power</Label>
          <PowerSelect
            channelUrl={channelUrl}
            value={power}
            onValueChange={setPower}
            forPerson
          />
        </div>
        <div className="grid gap-2">
          <Label>Expires after</Label>
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={0}
            value={lifetime}
            onValueChange={(v) => v && setLifetime(v)}
            className="w-full"
          >
            {LIFETIMES.map((l) => (
              <ToggleGroupItem key={l.value} value={l.value} className="flex-1">
                {l.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <p className="text-sm text-muted-foreground">
            {lifetime === "never"
              ? "The link works until someone joins or you revoke it."
              : "Zerno revokes the link once it expires and the app is open on one of your devices. Until then it still works."}
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="invite-note">Note</Label>
          <Textarea
            id="invite-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. For Bob from work"
            className="min-h-16"
          />
          <p className="text-sm text-muted-foreground">
            Everyone in the channel sees it.
          </p>
        </div>
      </PaneBody>
      <PaneFooter>
        <Button onClick={create} disabled={!power || creating}>
          {creating ? "Creating..." : "Create link"}
        </Button>
      </PaneFooter>
    </>
  )
}

// MARK: InviteLink

interface InviteLinkProps {
  link: string
  channelName: string
}

function InviteLink({ link, channelName }: InviteLinkProps) {
  const [copied, showCopied] = useCopied()

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
    } catch (e) {
      toast.error("Could not copy the link", {
        description: (e as Error).message,
      })
      return
    }
    showCopied()
  }

  const share = async () => {
    try {
      await navigator.share({ title: `Join #${channelName}`, url: link })
    } catch (e) {
      if ((e as Error).name === "AbortError") return
      toast.error("Could not share the link", {
        description: (e as Error).message,
      })
    }
  }

  return (
    <div className="grid justify-items-center gap-3">
      <QrCode
        value={link}
        label="Invite link"
        className="aspect-square w-full max-w-64"
      />
      <div className="grid w-full grid-cols-2 gap-2">
        <Button variant="outline" size="sm" onClick={copy}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? "Copied" : "Copy link"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={share}
          disabled={!("share" in navigator)}
        >
          <Share2Icon />
          Share
        </Button>
      </div>
    </div>
  )
}

// MARK: InviteNote

interface InviteNoteProps {
  channel: DocHandle<ZernoChannel>
  id: string
  invite: ZernoInvite
}

function InviteNote({ channel, id, invite }: InviteNoteProps) {
  const { service } = useAppContext()
  const saved = invite.note ?? ""
  const [note, setNote] = useState(saved)

  const save = async () => {
    try {
      await service.channels.editInviteNote({ channel, id, note })
    } catch (e) {
      toast.error("Could not save the note", {
        description: (e as Error).message,
      })
      return
    }
    toast.success("Note saved")
  }

  return (
    <div className="grid gap-2">
      <Label htmlFor="invite-note">Note</Label>
      <Textarea
        id="invite-note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="e.g. For Bob from work"
        className="min-h-16"
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Everyone in the channel sees it.
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={save}
          disabled={note.trim() === saved}
        >
          Save
        </Button>
      </div>
    </div>
  )
}

// MARK: InviteView

export function InviteView({
  channelUrl,
  invites,
  id,
  setView,
}: ViewProps & { id: string }) {
  const { account, workspace, service } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(channelUrl, { suspense: true })
  const link = useDocSelector(workspace, (d) => d.invites[id])
  const [revoking, setRevoking] = useState(false)
  const invite = invites[id]

  // Revoked here or on another device
  useEffect(() => {
    if (!invite) setView({ name: "invites" })
  }, [invite, setView])

  if (!invite) return null

  const canRevoke =
    invite.creator === account || channel.fullDoc().owner === account
  const isUsable = !invite.joined && !isPendingInviteExpired(invite)

  const revoke = async () => {
    setRevoking(true)
    try {
      await service.channels.revokeInvite({ workspace, channel, id })
    } catch (e) {
      toast.error("Could not revoke the link", {
        description: (e as Error).message,
      })
      setRevoking(false)
      return
    }
    toast.success(isUsable ? "Link revoked" : "Removed from the list")
  }

  return (
    <>
      <PaneBody>
        {isUsable && link && (
          <InviteLink link={link} channelName={channel.fullDoc().name} />
        )}

        {isUsable && !link && (
          <p className="text-sm text-muted-foreground">
            Only the person who created it has this link.
          </p>
        )}

        <Details>
          <Detail label="Status">
            <InviteStatus invite={invite} />
          </Detail>
          {invite.joined && (
            <Detail label="Joined">
              <AccountAvatarLink id={invite.joined} className="size-5" />
              <AccountLink id={invite.joined} className="min-w-0" />
            </Detail>
          )}
          <Detail label="Power">
            <PowerBadge power={invite.power} />
          </Detail>
          <Detail label="Created">
            <Timestamp timestamp={invite.created} />
          </Detail>
          {!invite.joined && (
            <Detail label="Expires">
              {invite.expires ? (
                <Timestamp timestamp={invite.expires} />
              ) : (
                <span className="text-xs text-muted-foreground">Never</span>
              )}
            </Detail>
          )}
          {!canRevoke && invite.note && (
            <Detail label="Note">
              <span className="min-w-0 break-words">{invite.note}</span>
            </Detail>
          )}
          <Detail label="Created by">
            <AccountAvatarLink id={invite.creator} className="size-5" />
            <AccountLink id={invite.creator} className="min-w-0" />
          </Detail>
        </Details>

        {canRevoke && <InviteNote channel={channel} id={id} invite={invite} />}
      </PaneBody>
      {canRevoke && (
        <PaneFooter>
          <Button variant="destructive" onClick={revoke} disabled={revoking}>
            {isUsable ? <UnlinkIcon /> : <Trash2Icon />}
            {isUsable ? "Revoke link" : "Remove from list"}
          </Button>
        </PaneFooter>
      )}
    </>
  )
}
