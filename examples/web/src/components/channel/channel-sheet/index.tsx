import { useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { ChevronLeftIcon } from "lucide-react"
import { useDocument, useGroupMembers } from "zerno-react"

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { EmojiText } from "@/components/emoji"
import type { ZernoChannel } from "@/service"

import { ChannelView } from "./channel"
import { RenameView } from "./rename"
import { MemberView } from "./member"
import { InvitesView, InviteView, NewInviteView } from "./invites"
import { AddView, AddByCodeView, AddFromContactsView } from "./add-member"

export type View =
  | { name: "channel" }
  | { name: "rename" }
  | { name: "add" }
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

// The root's title and description come from the channel itself
const HEADERS: Record<
  Exclude<View["name"], "channel">,
  { title: string; description: string; parent: View }
> = {
  rename: {
    title: "Rename channel",
    description: "Everyone in the channel sees the new name",
    parent: { name: "channel" },
  },
  add: {
    title: "Add people",
    description: "Pick how they join",
    parent: { name: "channel" },
  },
  member: {
    title: "Member",
    description: "What they can do in this channel",
    parent: { name: "channel" },
  },
  invites: {
    title: "Invite links",
    description: "Each link lets one person join",
    parent: { name: "add" },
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
    description: "They copy it from the account menu, bottom left",
    parent: { name: "add" },
  },
  "add-from-contacts": {
    title: "Add from contacts",
    description: "People from your other channels",
    parent: { name: "add" },
  },
}

// MARK: ChannelSheet

export function ChannelSheet({
  url,
  open,
  setOpen,
  view = { name: "channel" },
}: {
  url: AutomergeUrl
  open: boolean
  setOpen: (open: boolean) => void
  /** Where the sheet opens */
  view?: View
}) {
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent className="gap-0 outline-none focus-visible:ring-0">
        <ChannelSheetViews url={url} initial={view} />
      </SheetContent>
    </Sheet>
  )
}

// MARK: ChannelSheetViews

// Mounted only while the sheet is open, so every open starts on `initial`
function ChannelSheetViews({
  url,
  initial,
}: {
  url: AutomergeUrl
  initial: View
}) {
  const [view, setView] = useState<View>(initial)
  const [channel] = useDocument<ZernoChannel>(url, { suspense: true })
  const members = useGroupMembers(channel.group)

  let title: React.ReactNode = <EmojiText text={`#${channel.name}`} />
  let description = `${members.length} ${members.length === 1 ? "member" : "members"}`
  let parent: View | undefined
  if (view.name !== "channel") {
    const header = HEADERS[view.name]
    title = header.title
    description = header.description
    parent = header.parent
  }

  return (
    <>
      <SheetHeader>
        <div className="flex items-center gap-1 pr-8">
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
          <SheetTitle className="min-w-0 truncate">{title}</SheetTitle>
        </div>
        {/* The root lists the members right below */}
        <SheetDescription className={parent ? undefined : "sr-only"}>
          {description}
        </SheetDescription>
      </SheetHeader>
      <ViewBody view={view} url={url} setView={setView} />
    </>
  )
}

function ViewBody({ view, ...props }: ViewProps & { view: View }) {
  switch (view.name) {
    case "channel":
      return <ChannelView {...props} />
    case "rename":
      return <RenameView {...props} />
    case "add":
      return <AddView {...props} />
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
