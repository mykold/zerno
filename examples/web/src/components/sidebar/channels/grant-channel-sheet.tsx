import { useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { CheckIcon } from "lucide-react"
import { toast } from "sonner"
import {
  ContactCard,
  Power,
  decodeContactCard,
  useDocHandle,
  useMembers,
} from "zerno-react"

import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { useAppContext } from "@/app-context"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { ZernoChannel } from "@/service"
import { IdentityAvatar } from "@/components/identity-avatar"
import { ContactLabel } from "@/components/identifier"
import { useAddressBook } from "@/hooks/use-address-book"
import { cn } from "cn"
import { PowerSelect } from "@/components/power-select"

export interface GrantChannelSheetProps {
  url: AutomergeUrl
  open: boolean
  setOpen: (v: boolean) => void
}

export function GrantChannelSheet({
  url,
  open,
  setOpen,
}: GrantChannelSheetProps) {
  const { service } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(url, { suspense: true })

  type TabType = "contact-card" | "address-book"
  const [tab, setTab] = useState<TabType>("contact-card")

  const [power, setPower] = useState<string | undefined>()
  const [contactCard, setContactCard] = useState("")
  const [contactId, setContactId] = useState<string | undefined>()

  const addressBook = useAddressBook()
  const members = useMembers(channel.doc().groupUrl)
  const candidates = [...addressBook.keys()].filter(
    (id) => !members.some((member) => member.id === id)
  )

  const handleGrantChannel = async () => {
    if (!power) {
      toast.error("Select a power")
      return
    }

    let card: ContactCard
    try {
      if (tab === "contact-card") {
        if (!contactCard.trim()) {
          toast.error("Paste a contact card")
          return
        }
        card = decodeContactCard(contactCard.trim())
      } else {
        if (!contactId) {
          toast.error("Select a contact")
          return
        }
        card = ContactCard.fromJson(addressBook.get(contactId)!)
      }

      await service.workspaces.grantChannel({
        channel,
        contactCard: card,
        power: Power.fromString(power),
      })
    } catch (e) {
      const message = (e as Error).message
      toast.error("Could not grant power", { description: message })
      return
    }

    toast.success("Channel successfully granted")
    setOpen(false)
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent showCloseButton={false}>
        <SheetHeader>
          <SheetTitle>Grant channel power</SheetTitle>
          <SheetDescription>
            Select a user and choose the power they should have over this
            document.
          </SheetDescription>
        </SheetHeader>

        <div className="grid flex-1 auto-rows-min gap-6 px-4">
          <div className="grid gap-3">
            <Tabs value={tab} onValueChange={(v) => setTab(v as TabType)}>
              <TabsList className="w-full">
                <TabsTrigger value="contact-card">Contact card</TabsTrigger>
                <TabsTrigger value="address-book">Contacts</TabsTrigger>
              </TabsList>

              <TabsContent value="contact-card" className="mt-3">
                <div className="space-y-2">
                  <Label htmlFor="contact-card">
                    Paste a member's contact card
                  </Label>

                  <p className="text-sm text-muted-foreground">
                    The other user must share their contact card with you first.
                    They can copy it from the bottom-left corner of the app.
                    Paste the copied contact card here.
                  </p>

                  <Input
                    id="contact-card"
                    value={contactCard}
                    onChange={(e) => setContactCard(e.target.value)}
                    placeholder="AAAAU3siQWRkIjp7InBheWxvYWQiOnsic2hhcmVfa2V5IjpbMSwzMiwwXX0sImlzc3VlciI6WzEsMzIsMzJdLCJzaWduYXR1cmUiOlsxLDY0LDY0XX19NAMDb5S53gMoTXKX..."
                  />
                </div>
              </TabsContent>

              <TabsContent
                value="address-book"
                className="mt-3 flex flex-col gap-2"
              >
                {candidates.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    Everyone from your other channels is already here.
                  </p>
                )}
                {candidates.map((id) => (
                  <Button
                    key={id}
                    variant="outline"
                    aria-pressed={id === contactId}
                    onClick={() => setContactId(id)}
                    className={cn(
                      "justify-start",
                      id === contactId &&
                        "border-primary bg-primary/10 dark:border-primary dark:bg-primary/15"
                    )}
                  >
                    <IdentityAvatar id={id} className="size-5" />
                    <ContactLabel id={id} />
                    {id === contactId && <CheckIcon className="ms-auto" />}
                  </Button>
                ))}
              </TabsContent>
            </Tabs>
          </div>

          <div className="grid gap-3">
            <div>
              <Label>Power</Label>

              <p className="text-sm text-muted-foreground">
                Higher levels include all permissions from lower levels.
              </p>
            </div>

            <PowerSelect url={url} value={power} onValueChange={setPower} />
          </div>
        </div>

        <SheetFooter>
          <Button onClick={handleGrantChannel}>Save changes</Button>
          <SheetClose asChild>
            <Button variant="outline">Cancel</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
