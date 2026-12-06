import { HashIcon, UsersIcon } from "lucide-react"
import {
  useDocument,
  useMembers,
  type AutomergeUrl,
  type Group,
} from "zerno-react"

import { EmojiText } from "@/components/emoji"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Identifier, IdentifierAvatar } from "@/components/identifier"
import { ChannelSearch } from "@/components/channel/search"
import type { ZernoChannel } from "@/service"
import { useMemo } from "react"

export interface ChannelHeaderProps {
  url: AutomergeUrl
  channel: ZernoChannel
}

export function ChannelHeader({ url, channel }: ChannelHeaderProps) {
  const members = useMembers(channel.groupUrl)

  // The owner is whoever added the channel to its group
  const [group] = useDocument<Group>(channel.groupUrl, { suspense: false })
  const owner = group?.documents.find((doc) => doc.id === url)?.author

  const sortedMembers = useMemo(
    () =>
      [...members].sort(
        (a, b) =>
          Number(b.isSelf) - Number(a.isSelf) ||
          Number(b.id === owner) - Number(a.id === owner) ||
          b.access.level - a.access.level ||
          a.id.localeCompare(b.id)
      ),
    [members, owner]
  )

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
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="font-normal text-muted-foreground"
          >
            <UsersIcon />
            {members.length} {members.length === 1 ? "member" : "members"}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="max-h-[min(24rem,var(--radix-popover-content-available-height))] w-72 max-w-(--radix-popover-content-available-width) p-1"
          // Focusing the first member would open its identifier tooltip
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            ;(e.currentTarget as HTMLElement).focus()
          }}
        >
          <ScrollArea className="max-h-[inherit]">
            {sortedMembers.map((member) => {
              return (
                <div
                  key={member.id}
                  className="flex items-center gap-2 px-2 py-1.5"
                >
                  <IdentifierAvatar id={member.id} className="size-6" />
                  <span className="flex min-w-0 flex-1 gap-1 text-sm font-normal">
                    <Identifier id={member.id} className="min-w-0" />
                    {member.isSelf && (
                      <span className="text-muted-foreground">(you)</span>
                    )}
                  </span>
                  {member.id === owner && (
                    <Badge variant="secondary">owner</Badge>
                  )}
                  <Badge variant="outline">
                    {member.access.toString().toLowerCase()}
                  </Badge>
                </div>
              )
            })}
          </ScrollArea>
        </PopoverContent>
      </Popover>
    </header>
  )
}
