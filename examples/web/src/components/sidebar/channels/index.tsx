import { startTransition, useOptimistic } from "react"
import { useNavigate } from "react-router"
import {
  closestCenter,
  DndContext,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type Modifier,
} from "@dnd-kit/core"
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { toast } from "sonner"
import type { AutomergeUrl } from "@automerge/automerge-repo"

import {
  SidebarMenu,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { useAppContext } from "@/app-context"
import { useSelectedChannelUrl } from "@/hooks/navigation"
import { cn } from "cn"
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

// MARK: ChannelRow

interface ChannelRowProps {
  url: AutomergeUrl
  onMove: (by: number) => void
  children: React.ReactNode
}

function ChannelRow({ url, onMove, children }: ChannelRowProps) {
  const { setNodeRef, listeners, transform, transition, isDragging } =
    useSortable({ id: url })

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!e.altKey) return
    if (e.key === "ArrowUp") onMove(-1)
    else if (e.key === "ArrowDown") onMove(1)
    else return
    e.preventDefault()
  }

  return (
    <SidebarMenuItem
      ref={setNodeRef}
      {...listeners}
      onKeyDown={handleKeyDown}
      style={{
        transform: transform ? `translateY(${transform.y}px)` : undefined,
        transition,
      }}
      className={cn(
        "group/item select-none [-webkit-touch-callout:none]",
        isDragging && "z-10 rounded-md bg-sidebar shadow-md"
      )}
    >
      {children}
    </SidebarMenuItem>
  )
}

// MARK: Channels

const onlyVertical: Modifier = ({ transform }) => ({ ...transform, x: 0 })

export interface ChannelsProps {
  urls: AutomergeUrl[]
}

export function Channels({ urls }: ChannelsProps) {
  const navigate = useNavigate()

  const { workspace, service } = useAppContext()
  const selectedChannelUrl = useSelectedChannelUrl()

  // The dropped row stays in its new place while the change is written
  const [shown, setShown] = useOptimistic(urls)
  const move = (from: number, to: number) => {
    if (to < 0 || to >= shown.length || from === to) return
    startTransition(async () => {
      setShown(arrayMove(shown, from, to))
      try {
        await service.workspaces.moveChannel({
          workspace,
          channelUrl: shown[from],
          index: to,
        })
      } catch (e) {
        toast.error("Could not move the channel", {
          description: (e as Error).message,
        })
      }
    })
  }

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Held for a moment, or the list could not be scrolled
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    })
  )
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return
    move(
      shown.indexOf(active.id as AutomergeUrl),
      shown.indexOf(over.id as AutomergeUrl)
    )
  }

  return (
    <>
      <SidebarGroup>
        <SidebarGroupLabel>Channels</SidebarGroupLabel>
        {urls.length === 0 && (
          <p className="px-2 py-1 text-xs whitespace-normal text-muted-foreground group-data-[collapsible=icon]:hidden">
            No channels yet. Create or open one above.
          </p>
        )}
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[onlyVertical]}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={shown} strategy={verticalListSortingStrategy}>
            <SidebarMenu>
              {shown.map((url, index) => {
                const onChannelSelect = () => navigate(`/channels/${url}`)
                const onChannelClose = async () => {
                  await service.workspaces.closeChannel({
                    workspace,
                    channelId: url,
                  })
                  if (selectedChannelUrl === url) navigate("/")
                }

                return (
                  <ChannelRow
                    key={url}
                    url={url}
                    onMove={(by) => move(index, index + by)}
                  >
                    <Channel
                      url={url}
                      isSelected={selectedChannelUrl === url}
                      onChannelSelect={onChannelSelect}
                      onChannelClose={onChannelClose}
                    />
                  </ChannelRow>
                )
              })}
            </SidebarMenu>
          </SortableContext>
        </DndContext>
      </SidebarGroup>
    </>
  )
}
