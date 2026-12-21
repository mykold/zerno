import { useDeferredValue, useMemo, useState } from "react"
import { Virtuoso } from "react-virtuoso"
import tags from "lucide-static/tags.json"

import LucideIcon from "@/components/lucide-icon"
import { Input } from "@/components/ui/input"
import { VirtuosoScroller } from "@/components/virtuoso-scroller"

const COLUMNS = 8

const ICONS = Object.entries(tags).map(([name, tags]) => ({
  name,
  label: name.replaceAll("-", " "),
  tags: tags.join(" ").toLowerCase(),
}))

/** Icons with the words in their name come before those with them in the tags */
function findIcons(query: string): string[] {
  const words = query
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean)
  const byName: string[] = []
  const byTags: string[] = []
  for (const { name, label, tags } of ICONS) {
    if (words.every((word) => label.includes(word))) byName.push(name)
    else if (words.every((word) => `${label} ${tags}`.includes(word))) {
      byTags.push(name)
    }
  }
  return [...byName, ...byTags]
}

export interface IconPickerProps {
  icon: string | undefined
  onPick: (icon: string) => void
}

export default function IconPicker({ icon, onPick }: IconPickerProps) {
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query)
  const icons = useMemo(() => findIcons(deferredQuery), [deferredQuery])

  return (
    <>
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return
          e.preventDefault()
          if (icons[0]) onPick(icons[0])
        }}
        placeholder="Search icons"
        aria-label="Search icons"
        autoComplete="off"
      />
      {icons.length === 0 ? (
        <p className="flex min-h-48 flex-1 items-center justify-center text-sm text-muted-foreground">
          No icons found
        </p>
      ) : (
        <Virtuoso
          className="min-h-48 flex-1"
          components={{ Scroller: VirtuosoScroller }}
          totalCount={Math.ceil(icons.length / COLUMNS)}
          itemContent={(row) => (
            <div className="grid grid-cols-8">
              {icons.slice(row * COLUMNS, (row + 1) * COLUMNS).map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-label={name.replaceAll("-", " ")}
                  aria-pressed={name === icon}
                  title={name.replaceAll("-", " ")}
                  onClick={() => onPick(name)}
                  className="flex aspect-square cursor-pointer items-center justify-center rounded-md hover:bg-accent focus-visible:bg-accent focus-visible:outline-none aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                >
                  <LucideIcon name={name} className="size-5" />
                </button>
              ))}
            </div>
          )}
        />
      )}
    </>
  )
}
