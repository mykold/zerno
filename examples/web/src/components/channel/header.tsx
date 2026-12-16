import { useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import {
  ChevronDownIcon,
  HashIcon,
  NotebookPenIcon,
  UsersIcon,
  WifiOffIcon,
} from "lucide-react"
import { useGroupMembers } from "zerno-react"

import { EmojiText } from "@/components/emoji"
import { Button } from "@/components/ui/button"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { ChannelSheet } from "@/components/channel/channel-sheet"
import { ChannelSearch } from "@/components/channel/search"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useAppContext } from "@/app-context"
import { useNotesView } from "@/hooks/use-notes-view"
import { useOnline } from "@/hooks/use-online"
import { useRelayOffline } from "@/hooks/use-relay-connected"
import type { ZernoChannel } from "@/service"

export interface ChannelHeaderProps {
  url: AutomergeUrl
  channel: ZernoChannel
}

export function ChannelHeader({ url, channel }: ChannelHeaderProps) {
  const { account } = useAppContext()
  const members = useGroupMembers(channel.group)
  const [isSheetOpen, setIsSheetOpen] = useState(false)
  const isOffline = useRelayOffline()
  const notes = useNotesView()
  const online = useOnline()
  const onlineCount = members.filter(
    (member) => member.id !== account && online.has(member.id)
  ).length
  let about = `${members.length} ${members.length === 1 ? "member" : "members"}`
  if (onlineCount > 0) about += `, ${onlineCount} online`

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3 font-semibold md:px-6">
      <SidebarTrigger className="md:hidden" />
      <div className="flex min-w-0 flex-1 items-center">
        <Button
          variant="ghost"
          data-tour="members"
          className="-ml-2 max-w-full min-w-0 shrink gap-1.5 px-2 text-base font-semibold"
          aria-label={`#${channel.name}, ${about}`}
          onClick={() => setIsSheetOpen(true)}
        >
          <HashIcon className="size-5 shrink-0 text-muted-foreground" />
          <span className="truncate">
            <EmojiText text={channel.name} />
          </span>
          <span className="ml-1 flex shrink-0 items-center gap-1 text-sm font-normal text-muted-foreground">
            <UsersIcon className="size-3.5" />
            {members.length}
            {onlineCount > 0 && (
              <>
                <span className="ml-1.5 size-2 rounded-full bg-online" />
                {onlineCount}
                <span className="max-sm:hidden">online</span>
              </>
            )}
          </span>
          <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
        </Button>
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
      <Button
        variant={notes.view ? "secondary" : "ghost"}
        size="icon-sm"
        aria-label="Notes"
        aria-expanded={!!notes.view}
        data-tour="notes"
        className="text-muted-foreground"
        onClick={() => (notes.view ? notes.close() : notes.open("list"))}
      >
        <NotebookPenIcon />
      </Button>
      <ChannelSearch channel={channel} />
      <ChannelSheet url={url} open={isSheetOpen} setOpen={setIsSheetOpen} />
    </header>
  )
}
