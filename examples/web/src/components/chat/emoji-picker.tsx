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
import { EMOJI_GROUPS } from "@/lib/emoji-data"
import { cn } from "cn"

const COLUMNS = 8
const RECENT_KEY = "zerno-web.recent-emoji"
const RECENT_MAX = 2 * COLUMNS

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

interface Emoji {
  emoji: string
  name: string
}

const GROUPS = EMOJI_GROUPS.map(({ name, emoji }) => ({
  name,
  emoji: emoji.split("\n").map((line): Emoji => {
    const space = line.indexOf(" ")
    return { emoji: line.slice(0, space), name: line.slice(space + 1) }
  }),
}))

const BY_EMOJI = new Map(
  GROUPS.flatMap((group) => group.emoji).map((e) => [e.emoji, e])
)

// Kept on this device only, unlike everything else in the app
function readRecent(): Emoji[] {
  const recent: string[] = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]")
  return recent.flatMap((emoji) => BY_EMOJI.get(emoji) ?? [])
}

function rememberRecent(emoji: string) {
  const recent = [emoji, ...readRecent().map((e) => e.emoji)]
  const unique = [...new Set(recent)].slice(0, RECENT_MAX)
  localStorage.setItem(RECENT_KEY, JSON.stringify(unique))
}

function rowsOf(emoji: Emoji[]): Emoji[][] {
  const rows = []
  for (let i = 0; i < emoji.length; i += COLUMNS) {
    rows.push(emoji.slice(i, i + COLUMNS))
  }
  return rows
}

export interface EmojiPickerProps {
  onPick: (emoji: string) => void
}

// Lazy-loaded, so the emoji data stays out of the main bundle. Only the
// visible rows render, all ~1900 buttons at once made it lag
export default function EmojiPicker({ onPick }: EmojiPickerProps) {
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query)
  const [recent] = useState(readRecent)
  const virtuoso = useRef<GroupedVirtuosoHandle>(null)
  const [activeGroup, setActiveGroup] = useState(0)

  const { names, groupCounts, groupStarts, rows } = useMemo(() => {
    const words = deferredQuery.toLowerCase().split(/\s+/).filter(Boolean)
    const groups = [{ name: "Recent", emoji: recent }, ...GROUPS]
      .filter((group) => words.length === 0 || group.name !== "Recent")
      .map((group) => ({
        name: group.name,
        rows: rowsOf(
          group.emoji.filter((e) =>
            words.every((word) => e.name.includes(word))
          )
        ),
      }))
      .filter((group) => group.rows.length > 0)

    let start = 0
    return {
      names: groups.map((group) => group.name),
      groupCounts: groups.map((group) => group.rows.length),
      groupStarts: groups.map(
        (group) => (start += group.rows.length) - group.rows.length
      ),
      rows: groups.flatMap((group) => group.rows),
    }
  }, [deferredQuery, recent])

  const pick = (emoji: string) => {
    rememberRecent(emoji)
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
            className="h-64! overscroll-contain"
            groupCounts={groupCounts}
            rangeChanged={({ startIndex }) =>
              setActiveGroup(
                groupStarts.findLastIndex((start) => start <= startIndex)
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
                    <Emoji emoji={e.emoji} className="size-6" />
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
