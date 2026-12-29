import { useEffect, useRef } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { ChevronLeftIcon, XIcon } from "lucide-react"
import { useDocument } from "zerno-react"

import { Button } from "@/components/ui/button"
import { EmojiText } from "@/components/emoji"
import { SidePane } from "@/components/side-pane"
import { useDetails } from "@/hooks/navigation"
import type { DetailsView } from "@/lib/channel-link"
import type { ChannelContent, ZernoChannel } from "@/service"
import { changeSettings, settings } from "@/settings"

import { ChannelView } from "./channel"
import { EditView } from "./edit"
import { FileStoresView } from "./file-stores"
import { MemberView } from "./member"
import { InvitesView, InviteView } from "./invites"
import { AddView, AddByCodeView, AddFromContactsView } from "./add-member"

export interface ViewProps {
  channelUrl: AutomergeUrl
  invites: ChannelContent["invites"]
  setView: (view: DetailsView) => void
}

// The root's title comes from the channel itself
const HEADERS: Record<
  Exclude<DetailsView["name"], "channel">,
  { title: string; description: string; parent: DetailsView }
> = {
  edit: {
    title: "Name and icon",
    description: "Everyone in the channel sees them",
    parent: { name: "channel" },
  },
  "file-stores": {
    title: "File stores",
    description:
      "Files over 10 MB wait there for those who are away. The first with room takes them.",
    parent: { name: "channel" },
  },
  add: {
    title: "Add people",
    description: "Send a link to one person. It stops working once they join.",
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

// MARK: ChannelPane

export interface ChannelPaneProps {
  channelUrl: AutomergeUrl
  invites: ChannelContent["invites"]
  view: DetailsView
}

/** Who is in the channel and everything you can do with it */
export function ChannelPane(props: ChannelPaneProps) {
  return (
    <SidePane
      label="Channel"
      width={settings.channelPaneWidth}
      onResize={(channelPaneWidth) => changeSettings({ channelPaneWidth })}
    >
      <ChannelPaneViews {...props} />
    </SidePane>
  )
}

// MARK: ChannelPaneViews

function ChannelPaneViews({ view, ...props }: ChannelPaneProps) {
  const { open, close } = useDetails(props.channelUrl)
  const [channel] = useDocument<ZernoChannel>(props.channelUrl, {
    suspense: true,
  })
  const header = view.name === "channel" ? undefined : HEADERS[view.name]

  // What was pressed is gone with its view, so the keyboard goes on from the
  // title of the new one
  const titleRef = useRef<HTMLHeadingElement>(null)
  const shownRef = useRef(view.name)
  useEffect(() => {
    if (shownRef.current === view.name) return
    shownRef.current = view.name
    const pane = titleRef.current!.closest("aside")!
    if (!pane.contains(document.activeElement)) titleRef.current!.focus()
  }, [view.name])

  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-1 border-b pr-2 pl-4">
        {header && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Back"
            className="-ml-2"
            onClick={() => open(header.parent)}
          >
            <ChevronLeftIcon />
          </Button>
        )}
        <h2
          ref={titleRef}
          tabIndex={-1}
          className="min-w-0 flex-1 truncate text-base font-semibold outline-none"
        >
          {header ? header.title : <EmojiText text={`#${channel.name}`} />}
        </h2>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close details"
          onClick={close}
        >
          <XIcon />
        </Button>
      </header>
      {header && (
        <p className="px-4 pt-3 text-sm text-muted-foreground">
          {header.description}
        </p>
      )}
      <ViewBody view={view} {...props} setView={open} />
    </>
  )
}

function ViewBody({ view, ...props }: ViewProps & { view: DetailsView }) {
  switch (view.name) {
    case "channel":
      return <ChannelView {...props} />
    case "edit":
      return <EditView {...props} />
    case "file-stores":
      return <FileStoresView {...props} />
    case "add":
      return <AddView {...props} />
    case "member":
      return <MemberView key={view.id} {...props} id={view.id} />
    case "invites":
      return <InvitesView {...props} />
    case "invite":
      return <InviteView key={view.id} {...props} id={view.id} />
    case "add-by-code":
      return <AddByCodeView {...props} />
    case "add-from-contacts":
      return <AddFromContactsView {...props} />
  }
}
