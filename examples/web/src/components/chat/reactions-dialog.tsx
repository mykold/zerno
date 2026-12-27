import { useState } from "react"

import { AccountAvatar } from "@/components/account-avatar"
import { AccountName } from "@/components/account-name"
import { Emoji } from "@/components/emoji"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { Reaction } from "@/hooks/reactions"

const ALL = "all"

export interface ReactionsDialogProps {
  reactions: Reaction[]
  open: boolean
  setOpen: (open: boolean) => void
}

/** Who reacted, and with what */
export function ReactionsDialog({
  reactions,
  open,
  setOpen,
}: ReactionsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[80dvh] grid-rows-[auto_auto_minmax(0,1fr)] sm:max-w-sm"
      >
        <DialogTitle>Reactions</DialogTitle>
        <People reactions={reactions} />
      </DialogContent>
    </Dialog>
  )
}

function People({ reactions }: { reactions: Reaction[] }) {
  const [picked, setPicked] = useState(ALL)
  // The last one with it may have taken it back
  const shown = reactions.some(({ emoji }) => emoji === picked) ? picked : ALL

  const emojiOf = new Map<string /* Account id */, string[]>()
  for (const { emoji, authors } of reactions) {
    for (const id of authors) {
      emojiOf.set(id, [...(emojiOf.get(id) ?? []), emoji])
    }
  }
  const people = [...emojiOf].filter(
    ([, emojis]) => shown === ALL || emojis.includes(shown)
  )

  return (
    <>
      <ToggleGroup
        type="single"
        size="sm"
        spacing={1}
        aria-label="Reaction"
        value={shown}
        onValueChange={(emoji) => setPicked(emoji || ALL)}
        className="scrollbar-none w-full overflow-x-auto"
      >
        <ToggleGroupItem value={ALL} className="tabular-nums">
          All {emojiOf.size}
        </ToggleGroupItem>
        {reactions.map(({ emoji, authors }) => (
          <ToggleGroupItem
            key={emoji}
            value={emoji}
            aria-label={`${emoji} ${authors.length}`}
            className="tabular-nums"
          >
            <Emoji emoji={emoji} className="text-[1rem]" />
            {authors.length}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <ul className="-mx-4 space-y-2 overflow-y-auto px-4">
        {people.map(([id, emojis]) => (
          <li key={id} className="flex items-center gap-2 text-sm">
            <AccountAvatar id={id} className="size-7" />
            <span className="min-w-0 flex-1 truncate">
              <AccountName id={id} />
            </span>
            <span className="flex max-w-1/2 flex-wrap justify-end gap-0.5">
              {emojis.map((emoji) => (
                <Emoji key={emoji} emoji={emoji} className="text-[1.125rem]" />
              ))}
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}
