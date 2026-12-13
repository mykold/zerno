import { useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { ChevronDownIcon, HashIcon, UsersIcon, WifiOffIcon } from "lucide-react"
import { useGroupMembers } from "zerno-react"

import { EmojiText } from "@/components/emoji"
import { Button } from "@/components/ui/button"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { MembersSheet } from "@/components/channel/members-sheet"
import { ChannelSearch } from "@/components/channel/search"
import { ChannelMenu } from "@/components/channel/channel-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useRelayOffline } from "@/hooks/use-relay-connected"
import type { ZernoChannel } from "@/service"

export interface ChannelHeaderProps {
  url: AutomergeUrl
  channel: ZernoChannel
}

export function ChannelHeader({ url, channel }: ChannelHeaderProps) {
  const members = useGroupMembers(channel.group)
  const [isMembersOpen, setIsMembersOpen] = useState(false)
  const isOffline = useRelayOffline()

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3 font-semibold md:px-6">
      <SidebarTrigger className="md:hidden" />
      <div className="flex min-w-0 flex-1 items-center">
        <ChannelMenu url={url} channel={channel}>
          <Button
            variant="ghost"
            className="-ml-2 max-w-full min-w-0 shrink gap-1.5 px-2 text-base font-semibold"
            aria-label={`#${channel.name} actions`}
          >
            <HashIcon className="size-5 shrink-0 text-muted-foreground" />
            <span className="truncate">
              <EmojiText text={channel.name} />
            </span>
            <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
          </Button>
        </ChannelMenu>
      </div>
      {isOffline && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              tabIndex={0}
              className="flex items-center gap-1.5 px-2 text-sm font-normal text-muted-foreground outline-none"
            >
              <WifiOffIcon className="size-4" />
              <span className="max-sm:sr-only">Offline</span>
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs">
            New messages sync once you're back online
          </TooltipContent>
        </Tooltip>
      )}
      <ChannelSearch channel={channel} />
      <Button
        variant="ghost"
        size="sm"
        data-tour="members"
        className="font-normal text-muted-foreground"
        onClick={() => setIsMembersOpen(true)}
      >
        <UsersIcon />
        {members.length}{" "}
        <span className="max-sm:sr-only">
          {members.length === 1 ? "member" : "members"}
        </span>
      </Button>
      <MembersSheet url={url} open={isMembersOpen} setOpen={setIsMembersOpen} />
    </header>
  )
}
