import { useState } from "react"
import { CheckIcon, ContactIcon, KeyRoundIcon, LinkIcon } from "lucide-react"
import { toast } from "sonner"
import { Power, useDocHandle, useDocument, useGroupMembers } from "zerno-react"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { ItemDescription, ItemTitle } from "@/components/ui/item"
import { Separator } from "@/components/ui/separator"
import { AccountAvatar } from "@/components/account-avatar"
import { AccountName } from "@/components/account-name"
import { PowerSelect } from "@/components/power-select"
import { useAppContext } from "@/app-context"
import { useChannelAccounts } from "@/hooks/accounts"
import { usePickedPower } from "@/hooks/channels"
import type { ZernoChannel } from "@/service"
import { cn } from "cn"

import type { ViewProps } from "./index"
import { InviteForm } from "./invites"
import { List, ListButton, PaneBody, PaneFooter } from "./layout"

type Member = { code: string } | { account: string }

function useAddMember({ channelUrl, setView }: ViewProps) {
  const { service } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(channelUrl, { suspense: true })
  const [adding, setAdding] = useState(false)

  const add = async (member: Member, power: string) => {
    setAdding(true)
    try {
      await service.channels.addMember({
        channel,
        member,
        power: Power.fromString(power),
      })
    } catch (e) {
      toast.error("Could not add the member", {
        description: (e as Error).message,
      })
      setAdding(false)
      return
    }
    toast.success("Member added")
    setView({ name: "channel" })
  }

  return { add, adding }
}

// MARK: AddView

export function AddView({ channelUrl, invites, setView }: ViewProps) {
  let waiting = 0
  for (const invite of Object.values(invites)) {
    if (!invite.joined) waiting++
  }

  return (
    <PaneBody>
      <InviteForm channelUrl={channelUrl} setView={setView} />
      <Separator />
      <List>
        <ListButton
          icon={<LinkIcon />}
          onClick={() => setView({ name: "invites" })}
          actions={
            waiting > 0 && <Badge variant="secondary">{waiting} waiting</Badge>
          }
        >
          <ItemTitle className="font-normal">Invite links</ItemTitle>
          <ItemDescription>The ones that you already made.</ItemDescription>
        </ListButton>
        <ListButton
          icon={<KeyRoundIcon />}
          onClick={() => setView({ name: "add-by-code" })}
        >
          <ItemTitle className="font-normal">Account code</ItemTitle>
          <ItemDescription>
            They copy it from the account menu, bottom left.
          </ItemDescription>
        </ListButton>
        <ListButton
          icon={<ContactIcon />}
          onClick={() => setView({ name: "add-from-contacts" })}
        >
          <ItemTitle className="font-normal">Contacts</ItemTitle>
          <ItemDescription>People from your other channels.</ItemDescription>
        </ListButton>
      </List>
    </PaneBody>
  )
}

// MARK: AddByCodeView

export function AddByCodeView(props: ViewProps) {
  const { add, adding } = useAddMember(props)
  const [code, setCode] = useState("")
  const [power, setPower] = usePickedPower(props.channelUrl)

  return (
    <>
      <PaneBody>
        <div className="grid gap-2">
          <Label htmlFor="account-code">Account code</Label>
          <Input
            id="account-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="0747OfiCv/O8B9Ez5V6f6Gg4cD449p3r6..."
            autoComplete="off"
          />
        </div>
        <div className="grid gap-2">
          <Label>Power</Label>
          <PowerSelect
            channelUrl={props.channelUrl}
            value={power}
            onValueChange={setPower}
          />
        </div>
      </PaneBody>
      <PaneFooter>
        <Button
          onClick={() => add({ code: code.trim() }, power!)}
          disabled={!code.trim() || !power || adding}
        >
          Add
        </Button>
      </PaneFooter>
    </>
  )
}

// MARK: AddFromContactsView

export function AddFromContactsView(props: ViewProps) {
  const { add, adding } = useAddMember(props)
  const [channel] = useDocument<ZernoChannel>(props.channelUrl, {
    suspense: true,
  })
  const [contact, setContact] = useState<string | undefined>()
  const [power, setPower] = usePickedPower(props.channelUrl)

  const addressBook = useChannelAccounts()
  const members = useGroupMembers(channel.group)
  const candidates = addressBook.filter(
    (id) => !members.some((member) => member.id === id)
  )

  return (
    <>
      <PaneBody>
        <div className="grid gap-2">
          {candidates.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Everyone from your other channels is already here.
            </p>
          )}
          {candidates.map((id) => (
            <Button
              key={id}
              variant="outline"
              aria-pressed={id === contact}
              onClick={() => setContact(id)}
              className={cn(
                "justify-start",
                id === contact &&
                  "border-primary bg-primary/10 dark:border-primary dark:bg-primary/15"
              )}
            >
              <AccountAvatar id={id} className="size-5" />
              <AccountName id={id} />
              {id === contact && <CheckIcon className="ms-auto" />}
            </Button>
          ))}
        </div>
        {candidates.length > 0 && (
          <div className="grid gap-2">
            <Label>Power</Label>
            <PowerSelect
              channelUrl={props.channelUrl}
              value={power}
              onValueChange={setPower}
            />
          </div>
        )}
      </PaneBody>
      <PaneFooter>
        <Button
          onClick={() => add({ account: contact! }, power!)}
          disabled={
            !contact || !candidates.includes(contact) || !power || adding
          }
        >
          Add
        </Button>
      </PaneFooter>
    </>
  )
}
