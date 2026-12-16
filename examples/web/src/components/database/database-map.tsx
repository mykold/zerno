import { useMemo } from "react"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { EmojiText } from "@/components/emoji"
import { useSize } from "@/hooks/use-size"
import { treemap, visibleSizes, type Rect } from "@/lib/treemap"
import type { DatabaseEntry, DatabaseGroup } from "@/service"
import { cn } from "cn"
import { EntryIcon, EntryName } from "./entry"
import { Size, SpaceFill } from "./space"

const GAP = 2
const GROUP_PADDING = 4
const GROUP_TITLE = 24

// Share of the whole that even the smallest one is drawn with
const MIN_GROUP = 0.1
const MIN_ENTRY = 0.06

interface GroupBox {
  group: DatabaseGroup
  rect: Rect
  hasTitle: boolean
}

interface Tile {
  entry: DatabaseEntry
  rect: Rect
}

function toStyle({ x, y, width, height }: Rect): React.CSSProperties {
  return {
    left: x,
    top: y,
    width: Math.max(width - GAP, 1),
    height: Math.max(height - GAP, 1),
  }
}

function layout(groups: DatabaseGroup[], width: number, height: number) {
  const sizes = groups.map((group) => group.size)
  const box = { x: 0, y: 0, width, height }
  const rects = treemap(visibleSizes(sizes, MIN_GROUP), box)
  const boxes: GroupBox[] = []
  const tiles: Tile[] = []
  for (const [i, group] of groups.entries()) {
    const rect = rects[i]
    const isAlone = groups.length === 1
    const hasTitle = !isAlone && rect.width > 64 && rect.height > 48
    const padding = isAlone ? 0 : Math.min(GROUP_PADDING, rect.width / 8)
    const title = hasTitle ? GROUP_TITLE : padding
    if (!isAlone) boxes.push({ group, rect, hasTitle })

    const inside = treemap(
      visibleSizes(
        group.entries.map((entry) => entry.size),
        MIN_ENTRY
      ),
      {
        x: rect.x + padding,
        y: rect.y + title,
        width: Math.max(rect.width - padding * 2, 0),
        height: Math.max(rect.height - title - padding, 0),
      }
    )
    for (const [j, entry] of group.entries.entries()) {
      tiles.push({ entry, rect: inside[j] })
    }
  }
  return { boxes, tiles }
}

export interface DatabaseMapProps {
  groups: DatabaseGroup[]
  /** The entry under the pointer in the list, or the opened one */
  highlighted: string | undefined
  onSelectGroup: (id: string) => void
  onSelectEntry: (id: string) => void
}

/** Every rectangle is a document, a larger one takes more space */
export function DatabaseMap({
  groups,
  highlighted,
  onSelectGroup,
  onSelectEntry,
}: DatabaseMapProps) {
  const { ref, width, height } = useSize<HTMLDivElement>()
  const { boxes, tiles } = useMemo(
    () => layout(groups, width, height),
    [groups, width, height]
  )

  return (
    // The list beside it has the same buttons for a keyboard or a screen reader
    <div ref={ref} aria-hidden className="relative size-full">
      {boxes.map(({ group, rect, hasTitle }) => (
        <button
          key={group.id}
          type="button"
          tabIndex={-1}
          onClick={() => onSelectGroup(group.id)}
          style={toStyle(rect)}
          className="absolute flex items-start gap-2 overflow-hidden rounded-md bg-muted px-2 pt-1 text-left text-xs transition-colors hover:bg-foreground/15"
        >
          {hasTitle && (
            <>
              <span className="min-w-0 truncate font-medium">
                <EmojiText text={group.name} />
              </span>
              {rect.width > 150 && (
                <Size
                  bytes={group.size}
                  className="ml-auto text-muted-foreground"
                />
              )}
            </>
          )}
        </button>
      ))}
      {tiles.map(({ entry, rect }) => (
        <Tooltip key={entry.id}>
          <TooltipTrigger asChild>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => onSelectEntry(entry.id)}
              style={toStyle(rect)}
              className={cn(
                "absolute overflow-hidden rounded-[3px] bg-card text-left text-xs transition-[left,top,width,height,opacity,filter] duration-200 hover:z-10 hover:brightness-110 motion-reduce:transition-none",
                highlighted && highlighted !== entry.id && "opacity-50",
                highlighted === entry.id && "z-10 outline-2 outline-foreground"
              )}
            >
              <SpaceFill used={entry.used} size={entry.size} />
              {rect.width > 28 && rect.height > 24 && (
                <span className="absolute inset-x-1.5 top-1 flex flex-col">
                  <span className="flex min-w-0 items-center gap-1 font-medium">
                    <EntryIcon entry={entry} />
                    {rect.width > 72 && (
                      <span className="truncate">
                        <EntryName entry={entry} />
                      </span>
                    )}
                  </span>
                  {rect.width > 64 && rect.height > 44 && (
                    <Size bytes={entry.size} />
                  )}
                </span>
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" className="text-xs">
            <Size bytes={entry.size} className="font-medium" />
            <span>
              <EntryName entry={entry} />
            </span>
          </TooltipContent>
        </Tooltip>
      ))}
    </div>
  )
}
