import { Suspense } from "react"
import { useNavigate } from "react-router"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"

import {
  SidebarMenu,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { useAppContext } from "@/app-context"
import { useSelectedChannelUrl } from "@/hooks/use-selected-channel-url"
import { Channel } from "./channel"

// SidebarMenuSkeleton picks a random width on every mount, so remounts
// during startup made the bars jump
export function ChannelItemSkeleton() {
  return (
    <SidebarMenuItem className="flex h-8 items-center gap-2 px-2">
      <Skeleton className="size-4 rounded-md" />
      <Skeleton className="h-4 w-3/5" />
    </SidebarMenuItem>
  )
}

export interface ChannelsProps {
  urls: AutomergeUrl[]
}

export function Channels({ urls }: ChannelsProps) {
  const navigate = useNavigate()

  const { workspace, service } = useAppContext()
  const selectedChannelUrl = useSelectedChannelUrl()

  return (
    <>
      <SidebarGroup className="group-data-[collapsible=icon]:hidden">
        <SidebarGroupLabel>Channels</SidebarGroupLabel>
        {urls.length === 0 && (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            No channels yet. Create or open one above.
          </p>
        )}
        <SidebarMenu>
          {urls.map((url) => {
            const onChannelSelect = () => navigate(`/channels/${url}`)
            const onChannelCopyUrl = () => {
              navigator.clipboard.writeText(url)
              toast.success("Channel URL copied to clipboard")
            }
            const onChannelClose = async () => {
              await service.workspaces.closeChannel({
                workspace,
                channelId: url,
              })
              if (selectedChannelUrl === url) navigate("/")
            }

            // Each row waits for its own channel, never for the others
            return (
              <Suspense key={url} fallback={<ChannelItemSkeleton />}>
                <Channel
                  url={url}
                  isSelected={selectedChannelUrl === url}
                  onChannelSelect={onChannelSelect}
                  onChannelCopyUrl={onChannelCopyUrl}
                  onChannelClose={onChannelClose}
                />
              </Suspense>
            )
          })}
        </SidebarMenu>
      </SidebarGroup>
    </>
  )
}
