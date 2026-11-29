import { HashIcon, UsersIcon } from "lucide-react"
import { useMembers } from "zerno-react"

import { IdentityAvatar } from "@/components/identity-avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Identifier } from "@/components/identifier"
import type { ZernoChannel } from "@/service"
import { useMemo } from "react"

export interface ChannelHeaderProps {
  channel: ZernoChannel
}

export function ChannelHeader({ channel }: ChannelHeaderProps) {
  const members = useMembers(channel.groupUrl)

  const sortedMembers = useMemo(
    () =>
      [...members].sort(
        (a, b) => b.access.level - a.access.level || a.id.localeCompare(b.id)
      ),
    [members]
  )

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3 font-semibold md:px-6">
      <SidebarTrigger className="md:hidden" />
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <HashIcon className="h-5 w-5 shrink-0 text-muted-foreground" />
        <span className="truncate">{channel.name}</span>
      </div>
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
                  <IdentityAvatar id={member.id} className="size-6" />
                  <span className="min-w-0 flex-1 truncate text-sm font-normal">
                    <Identifier id={member.id} />
                    {member.isSelf && (
                      <span className="text-muted-foreground"> (you)</span>
                    )}
                  </span>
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
