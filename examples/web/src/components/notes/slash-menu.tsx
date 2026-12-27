import { useEffect, useMemo, useRef, useState } from "react"

import {
  InsertList,
  type InsertListProps,
  type InsertSource,
} from "@/components/notes/insert-list"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import type { Slash } from "@/lib/editor/embeds"

export interface SlashMenuProps extends InsertSource {
  slash: Slash
  onInsert: InsertListProps["onInsert"]
}

/** What can be inserted at a `/`. The text keeps the focus and gives its keys */
export function SlashMenu({ slash, onInsert, ...source }: SlashMenuProps) {
  const { view, from, query } = slash
  const [closedAt, setClosedAt] = useState<number>()
  const isOpen = from !== closedAt
  const onKey = useRef<(key: string) => boolean>(null)

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
      if (!onKey.current?.(e.key)) return
      e.preventDefault()
      e.stopPropagation()
    }
    // Before the editor does something with them
    view.dom.addEventListener("keydown", onKeyDown, true)
    return () => view.dom.removeEventListener("keydown", onKeyDown, true)
  }, [view, isOpen])

  const anchor = useMemo(() => {
    const getBoundingClientRect = () => {
      const place = view.coordsAtPos(from)
      if (!place) return view.dom.getBoundingClientRect()
      const { left, top, bottom } = place
      return new DOMRect(left, top, 0, bottom - top)
    }
    return { current: { getBoundingClientRect } }
  }, [view, from])

  return (
    <Popover open={isOpen} onOpenChange={() => setClosedAt(from)}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        align="start"
        className="max-h-96 p-1"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <InsertList {...source} query={query} onInsert={onInsert} ref={onKey} />
      </PopoverContent>
    </Popover>
  )
}
