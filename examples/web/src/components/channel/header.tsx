import { useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { HashIcon, UsersIcon } from "lucide-react"
import { useGroupMembers } from "zerno-react"

import { EmojiText } from "@/components/emoji"
import { Button } from "@/components/ui/button"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { MembersSheet } from "@/components/channel/members-sheet"
import { ChannelSearch } from "@/components/channel/search"
import type { ZernoChannel } from "@/service"

export interface ChannelHeaderProps {
  url: AutomergeUrl
  channel: ZernoChannel
}

export function ChannelHeader({ url, channel }: ChannelHeaderProps) {
  const members = useGroupMembers(channel.group)
  const [isMembersOpen, setIsMembersOpen] = useState(false)

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3 font-semibold md:px-6">
      <SidebarTrigger className="md:hidden" />
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <HashIcon className="h-5 w-5 shrink-0 text-muted-foreground" />
        <span className="truncate">
          <EmojiText text={channel.name} />
        </span>
      </div>
      <ChannelSearch channel={channel} />
      <Button
        variant="ghost"
        size="sm"
        data-tour="members"
        className="font-normal text-muted-foreground"
        onClick={() => setIsMembersOpen(true)}
      >
        <UsersIcon />
        {members.length} {members.length === 1 ? "member" : "members"}
      </Button>
      <MembersSheet url={url} open={isMembersOpen} setOpen={setIsMembersOpen} />
    </header>
  )
}
