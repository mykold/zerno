import { startTransition, useOptimistic, useState } from "react"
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
import { channelPath } from "@/lib/channel-link"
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
  channelUrl: AutomergeUrl
  onMove: (by: number) => void
  children: React.ReactNode
}

function ChannelRow({ channelUrl, onMove, children }: ChannelRowProps) {
  const { setNodeRef, listeners, transform, transition, isDragging } =
    useSortable({ id: channelUrl })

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

const HOLD_TOLERANCE_PX = 8

const onlyVertical: Modifier = ({ transform }) => ({ ...transform, x: 0 })

export interface ChannelsProps {
  channelUrls: AutomergeUrl[]
}

export function Channels({ channelUrls }: ChannelsProps) {
  const navigate = useNavigate()

  const { workspace, service } = useAppContext()
  const selectedChannelUrl = useSelectedChannelUrl()

  // The dropped row stays in its new place while the change is written
  const [shownUrls, setShownUrls] = useOptimistic(channelUrls)
  const move = (from: number, to: number) => {
    if (to < 0 || to >= shownUrls.length || from === to) return
    startTransition(async () => {
      setShownUrls(arrayMove(shownUrls, from, to))
      try {
        await service.channelList.move({
          workspace,
          channelUrl: shownUrls[from],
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
      activationConstraint: { delay: 250, tolerance: HOLD_TOLERANCE_PX },
    })
  )
  const [menuUrl, setMenuUrl] = useState<AutomergeUrl>()
  const handleDragEnd = ({
    active,
    over,
    delta,
    activatorEvent,
  }: DragEndEvent) => {
    // Held and let go where it was
    const isHeld = Math.hypot(delta.x, delta.y) < HOLD_TOLERANCE_PX
    if (isHeld && !(activatorEvent instanceof MouseEvent)) {
      setMenuUrl(active.id as AutomergeUrl)
      return
    }
    if (!over) return
    move(
      shownUrls.indexOf(active.id as AutomergeUrl),
      shownUrls.indexOf(over.id as AutomergeUrl)
    )
  }

  return (
    <>
      <SidebarGroup>
        <SidebarGroupLabel>Channels</SidebarGroupLabel>
        {channelUrls.length === 0 && (
          <p className="px-2 py-1 text-xs whitespace-normal text-muted-foreground md:hidden">
            No channels yet. Create or open one above.
          </p>
        )}
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[onlyVertical]}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={shownUrls}
            strategy={verticalListSortingStrategy}
          >
            <SidebarMenu>
              {shownUrls.map((channelUrl, index) => {
                const onChannelSelect = () =>
                  navigate(channelPath({ channelUrl }))

                return (
                  <ChannelRow
                    key={channelUrl}
                    channelUrl={channelUrl}
                    onMove={(by) => move(index, index + by)}
                  >
                    <Channel
                      channelUrl={channelUrl}
                      isSelected={selectedChannelUrl === channelUrl}
                      onChannelSelect={onChannelSelect}
                      isMenuOpen={menuUrl === channelUrl}
                      setMenuOpen={(isOpen) =>
                        setMenuUrl(isOpen ? channelUrl : undefined)
                      }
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
