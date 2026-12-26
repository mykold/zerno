import { NotebookPenIcon, UsersIcon, WifiOffIcon } from "lucide-react"
import { useGroupMembers, type AutomergeUrl } from "zerno-react"

import { ChannelIcon } from "@/components/channel-icon"
import { EmojiText } from "@/components/emoji"
import { Button } from "@/components/ui/button"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { ChannelSearch } from "@/components/channel/search"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useNotSent } from "@/hooks/messages"
import { useChannelPane, useNotesView } from "@/hooks/navigation"
import { useOnline } from "@/hooks/presence"
import { useRelayOffline } from "@/hooks/relay"
import type { ZernoChannel } from "@/service"

export interface ChannelHeaderProps {
  channelUrl: AutomergeUrl
  channel: ZernoChannel
  isSaved: boolean
  isPaneOpen: boolean
}

export function ChannelHeader({
  channelUrl,
  channel,
  isSaved,
  isPaneOpen,
}: ChannelHeaderProps) {
  const members = useGroupMembers(channel.group)
  const isOffline = useRelayOffline()
  const notSent = useNotSent()
  const notes = useNotesView()
  const pane = useChannelPane()
  const online = useOnline()
  const onlineCount = members.filter((member) => online.has(member.id)).length
  let about = `${members.length} ${members.length === 1 ? "member" : "members"}`
  if (onlineCount > 0) about += `, ${onlineCount} online`

  const title = (
    <>
      <ChannelIcon
        icon={channel.icon}
        className="size-5 shrink-0 text-muted-foreground"
      />
      <span className="truncate">
        <EmojiText text={channel.name} />
      </span>
    </>
  )

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3 font-semibold md:px-6">
      <SidebarTrigger className="md:hidden" />
      <div className="flex min-w-0 flex-1 items-center">
        {isSaved ? (
          <h1 className="flex min-w-0 items-center gap-1.5 text-base">
            {title}
          </h1>
        ) : (
          <Button
            variant="ghost"
            className="-ml-2 max-w-full min-w-0 shrink gap-1.5 px-2 text-base font-semibold"
            aria-label={`#${channel.name}, channel details`}
            onClick={() => pane.open({ name: "channel" })}
          >
            {title}
          </Button>
        )}
      </div>
      {isOffline && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              tabIndex={0}
              className="flex items-center gap-1.5 px-2 text-sm font-normal text-muted-foreground outline-none"
            >
              <WifiOffIcon className="size-4" />
              <span className="max-sm:sr-only">
                Offline{notSent.size > 0 && `, ${notSent.size} not sent`}
              </span>
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs">
            New messages sync once you're back online
          </TooltipContent>
        </Tooltip>
      )}
      {!isSaved && (
        <Button
          variant={isPaneOpen ? "secondary" : "ghost"}
          size="sm"
          aria-label={about}
          aria-expanded={isPaneOpen}
          data-tour="members"
          className="shrink-0 gap-1.5 px-2 font-normal text-muted-foreground tabular-nums"
          onClick={() =>
            isPaneOpen ? pane.close() : pane.open({ name: "channel" })
          }
        >
          <UsersIcon />
          {members.length}
          {onlineCount > 0 && (
            <>
              <span className="ml-1 size-2 rounded-full bg-online" />
              {onlineCount}
            </>
          )}
        </Button>
      )}
      <Tooltip>
        <TooltipTrigger asChild>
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
        </TooltipTrigger>
        <TooltipContent side="bottom">Notes</TooltipContent>
      </Tooltip>
      <ChannelSearch channelUrl={channelUrl} />
    </header>
  )
}
