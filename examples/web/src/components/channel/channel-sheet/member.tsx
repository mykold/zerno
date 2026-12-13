import { useState } from "react"
import { UserMinusIcon } from "lucide-react"
import { toast } from "sonner"
import {
  Power,
  useDevices,
  useDocHandle,
  useDocument,
  useGroupMembers,
  usePower,
} from "zerno-react"

import { SheetFooter } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  ContactLabel,
  Identifier,
  IdentifierAvatar,
} from "@/components/identifier"
import { PowerBadge, type Member } from "@/components/member-row"
import { PowerSelect } from "@/components/power-select"
import { useAppContext } from "@/app-context"
import type { ZernoChannel } from "@/service"

import type { ViewProps } from "./index"
import { Detail, Details, SheetBody } from "./layout"

/**
 * An admin manages everyone but the owner. Anyone else only the members they
 * added, by code or through their invite link: keyhive refuses the rest.
 */
export function useCanManage(url: ViewProps["url"]) {
  const { account } = useAppContext()
  const [channel] = useDocument<ZernoChannel>(url, { suspense: true })
  const power = usePower(url)
  const devices = useDevices(account)

  return (member: Member) => {
    if (member.id === account || member.id === channel.owner) return false
    if (!power?.atLeast(Power.edit())) return false
    if (power.atLeast(Power.admin())) return true
    if (!member.addedBy) return false
    if (devices.includes(member.addedBy)) return true
    return channel.invites?.[member.addedBy]?.creator === account
  }
}

// MARK: MemberView

export function MemberView({ url, id, setView }: ViewProps & { id: string }) {
  const { service } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(url, { suspense: true })
  const [doc] = useDocument<ZernoChannel>(url, { suspense: true })
  const member = useGroupMembers(doc.group).find((m) => m.id === id)
  const canManage = useCanManage(url)
  const [power, setPower] = useState<string | undefined>()
  const [saving, setSaving] = useState(false)

  if (!member) return null

  const current = member.power.toString().toLowerCase()
  const selected = power ?? current

  const save = async () => {
    setSaving(true)
    try {
      await service.workspaces.changeMemberPower({
        channel,
        member: id,
        power: Power.fromString(selected),
      })
    } catch (e) {
      toast.error("Could not change the power", {
        description: (e as Error).message,
      })
      setSaving(false)
      return
    }
    toast.success("Power changed")
    setView({ name: "channel" })
  }

  const remove = async () => {
    setSaving(true)
    try {
      await service.workspaces.removeMember({ channel, member: id })
    } catch (e) {
      toast.error("Could not remove the member", {
        description: (e as Error).message,
      })
      setSaving(false)
      return
    }
    toast.success("Member removed")
    setView({ name: "channel" })
  }

  return (
    <>
      <SheetBody>
        <Details>
          <Detail label="Account">
            <IdentifierAvatar id={id} className="size-5" />
            <Identifier id={id} className="min-w-0" />
          </Detail>
          <Detail label="Power">
            <PowerBadge power={member.power} />
          </Detail>
        </Details>

        {canManage(member) && (
          <div className="grid gap-2">
            <Label>Change power</Label>
            <PowerSelect
              url={url}
              value={selected}
              onValueChange={setPower}
              forPerson
            />
          </div>
        )}
      </SheetBody>
      {canManage(member) && (
        <SheetFooter>
          <Button onClick={save} disabled={selected === current || saving}>
            Save
          </Button>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="destructive" disabled={saving}>
                <UserMinusIcon />
                Remove from channel
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  Remove <ContactLabel id={id} /> from #{doc.name}?
                </DialogTitle>
                <DialogDescription>
                  They stop getting new messages. What they already have stays
                  on their devices.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">Cancel</Button>
                </DialogClose>
                <Button variant="destructive" onClick={remove} autoFocus>
                  Remove
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </SheetFooter>
      )}
    </>
  )
}
