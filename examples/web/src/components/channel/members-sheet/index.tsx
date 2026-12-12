import { useEffect, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { ChevronLeftIcon } from "lucide-react"
import { useDocHandle, useKeyhiveVersion } from "zerno-react"

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { useAppContext } from "@/app-context"
import type { ZernoChannel } from "@/service"

import { MembersView } from "./members"
import { MemberView } from "./member"
import { InvitesView, InviteView, NewInviteView } from "./invites"
import { AddByCodeView, AddFromContactsView } from "./add-member"

export type View =
  | { name: "members" }
  | { name: "member"; id: string }
  | { name: "invites" }
  | { name: "new-invite" }
  | { name: "invite"; id: string }
  | { name: "add-by-code" }
  | { name: "add-from-contacts" }

export interface ViewProps {
  url: AutomergeUrl
  setView: (view: View) => void
}

const HEADERS: Record<
  View["name"],
  { title: string; description: string; parent?: View }
> = {
  members: {
    title: "Members",
    description: "Who can see this channel",
  },
  member: {
    title: "Member",
    description: "What they can do in this channel",
    parent: { name: "members" },
  },
  invites: {
    title: "Invite links",
    description: "Each link lets one person join",
    parent: { name: "members" },
  },
  "new-invite": {
    title: "New invite link",
    description: "Send it to one person. It stops working once they join.",
    parent: { name: "invites" },
  },
  invite: {
    title: "Invite link",
    description: "For one person",
    parent: { name: "invites" },
  },
  "add-by-code": {
    title: "Add by account code",
    description: "They copy it from the bottom-left corner of the app",
    parent: { name: "members" },
  },
  "add-from-contacts": {
    title: "Add from contacts",
    description: "People from your other channels",
    parent: { name: "members" },
  },
}

// MARK: MembersSheet

export function MembersSheet({
  url,
  open,
  setOpen,
}: {
  url: AutomergeUrl
  open: boolean
  setOpen: (open: boolean) => void
}) {
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        showCloseButton={false}
        className="gap-0 outline-none focus-visible:ring-0"
      >
        <MembersSheetViews url={url} />
      </SheetContent>
    </Sheet>
  )
}

// MARK: MembersSheetViews

// Mounted only while the sheet is open, so every open starts on Members
function MembersSheetViews({ url }: { url: AutomergeUrl }) {
  const { workspace, service } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(url, { suspense: true })
  const version = useKeyhiveVersion()
  const [view, setView] = useState<View>({ name: "members" })

  // Who joined through this account's invites; a used invite stops working
  useEffect(() => {
    service.workspaces
      .settleInvites({ workspace, channel })
      .catch((e) => console.error("Could not settle invites", e))
  }, [service, workspace, channel, version])

  const { title, description, parent } = HEADERS[view.name]

  return (
    <>
      <SheetHeader>
        <div className="flex items-center gap-1">
          {parent && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Back"
              className="-ms-2"
              onClick={() => setView(parent)}
            >
              <ChevronLeftIcon />
            </Button>
          )}
          <SheetTitle>{title}</SheetTitle>
        </div>
        <SheetDescription>{description}</SheetDescription>
      </SheetHeader>
      <ViewBody view={view} url={url} setView={setView} />
    </>
  )
}

function ViewBody({ view, ...props }: ViewProps & { view: View }) {
  switch (view.name) {
    case "members":
      return <MembersView {...props} />
    case "member":
      return <MemberView {...props} id={view.id} />
    case "invites":
      return <InvitesView {...props} />
    case "new-invite":
      return <NewInviteView {...props} />
    case "invite":
      return <InviteView {...props} id={view.id} />
    case "add-by-code":
      return <AddByCodeView {...props} />
    case "add-from-contacts":
      return <AddFromContactsView {...props} />
  }
}
