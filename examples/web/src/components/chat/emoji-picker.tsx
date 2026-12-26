import { useDeferredValue, useMemo, useRef, useState } from "react"
import { GroupedVirtuoso, type GroupedVirtuosoHandle } from "react-virtuoso"
import {
  AppleIcon,
  ClockIcon,
  FlagIcon,
  HeartIcon,
  LightbulbIcon,
  PawPrintIcon,
  PlaneIcon,
  SmileIcon,
  TrophyIcon,
  UserIcon,
  type LucideIcon,
} from "lucide-react"

import { Emoji } from "@/components/emoji"
import { Input } from "@/components/ui/input"
import { VirtuosoScroller } from "@/components/virtuoso-scroller"
import {
  EMOJI_BY_CHARACTER,
  EMOJI_GROUPS,
  type EmojiInfo,
} from "@/lib/emoji-data"
import { useRecentEmoji } from "@/hooks/reactions"
import { cn } from "cn"

const COLUMNS = 8

const ICONS: Record<string, LucideIcon> = {
  Recent: ClockIcon,
  "Smileys & Emotion": SmileIcon,
  "People & Body": UserIcon,
  "Animals & Nature": PawPrintIcon,
  "Food & Drink": AppleIcon,
  "Travel & Places": PlaneIcon,
  Activities: TrophyIcon,
  Objects: LightbulbIcon,
  Symbols: HeartIcon,
  Flags: FlagIcon,
}

function rowsOf(emoji: EmojiInfo[]): EmojiInfo[][] {
  const rows = []
  for (let i = 0; i < emoji.length; i += COLUMNS) {
    rows.push(emoji.slice(i, i + COLUMNS))
  }
  return rows
}

function matches(emoji: EmojiInfo, words: string[]) {
  return words.every(
    (word) =>
      emoji.name.includes(word) ||
      emoji.codes.some((code) => code.includes(word))
  )
}

/** The rows of all groups in one list, a group has `counts[i]` from `starts[i]` */
function findEmoji(query: string, recent: EmojiInfo[]) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  let groups = EMOJI_GROUPS
  if (words.length === 0) {
    groups = [{ name: "Recent", emoji: recent }, ...EMOJI_GROUPS]
  }

  const names: string[] = []
  const counts: number[] = []
  const starts: number[] = []
  const rows: EmojiInfo[][] = []
  for (const { name, emoji } of groups) {
    const found = rowsOf(emoji.filter((e) => matches(e, words)))
    if (found.length === 0) continue
    names.push(name)
    counts.push(found.length)
    starts.push(rows.length)
    rows.push(...found)
  }
  return { names, counts, starts, rows }
}

export interface EmojiPickerProps {
  onPick: (emoji: string) => void
}

// Lazy-loaded, so the emoji data stays out of the main bundle. Only the
// visible rows render, all ~1900 buttons at once made it lag
export default function EmojiPicker({ onPick }: EmojiPickerProps) {
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query)
  const [recentEmoji, rememberRecentEmoji] = useRecentEmoji()
  // Read once, so the picker does not shift under the pointer
  const [recent] = useState(() =>
    recentEmoji.flatMap((emoji) => EMOJI_BY_CHARACTER.get(emoji) ?? [])
  )
  const virtuoso = useRef<GroupedVirtuosoHandle>(null)
  const [activeGroup, setActiveGroup] = useState(0)

  const { names, counts, starts, rows } = useMemo(
    () => findEmoji(deferredQuery, recent),
    [deferredQuery, recent]
  )

  const pick = (emoji: string) => {
    rememberRecentEmoji(emoji)
    onPick(emoji)
  }

  // One listener for every button instead of one per emoji
  const handleClick = (e: React.MouseEvent) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>(
      "[data-emoji]"
    )
    if (button) pick(button.dataset.emoji!)
  }

  return (
    <div className="grid w-72 gap-2">
      <Input
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && rows[0]) pick(rows[0][0].emoji)
        }}
        placeholder="Search emoji"
        aria-label="Search emoji"
        autoComplete="off"
      />
      <div role="tablist" aria-label="Categories" className="flex">
        {names.map((name, index) => {
          const Icon = ICONS[name]
          return (
            <button
              key={name}
              type="button"
              role="tab"
              aria-label={name}
              aria-selected={index === activeGroup}
              title={name}
              onClick={() =>
                virtuoso.current?.scrollToIndex({ groupIndex: index })
              }
              className={cn(
                "flex flex-1 cursor-pointer justify-center rounded-md py-1.5 text-muted-foreground hover:text-foreground",
                "aria-selected:bg-accent aria-selected:text-foreground"
              )}
            >
              <Icon className="size-4" />
            </button>
          )
        })}
      </div>
      <div onClick={handleClick}>
        {rows.length === 0 ? (
          <p className="flex h-64 items-center justify-center text-sm text-muted-foreground">
            No emoji found
          </p>
        ) : (
          <GroupedVirtuoso
            ref={virtuoso}
            className="h-64"
            components={{ Scroller: VirtuosoScroller }}
            groupCounts={counts}
            rangeChanged={({ startIndex }) =>
              setActiveGroup(
                starts.findLastIndex((start) => start <= startIndex)
              )
            }
            groupContent={(index) => (
              <h3 className="bg-popover py-1 text-xs font-medium text-muted-foreground">
                {names[index]}
              </h3>
            )}
            itemContent={(index) => (
              <div className="grid grid-cols-8">
                {rows[index].map((e) => (
                  <button
                    key={e.emoji}
                    type="button"
                    data-emoji={e.emoji}
                    aria-label={e.name}
                    className="flex aspect-square cursor-pointer items-center justify-center rounded-md hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                  >
                    <Emoji emoji={e.emoji} className="text-[1.5rem]" />
                  </button>
                ))}
              </div>
            )}
          />
        )}
      </div>
    </div>
  )
}
