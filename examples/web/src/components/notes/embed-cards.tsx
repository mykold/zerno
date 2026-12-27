import { useCallback, useState, type ReactPortal } from "react"
import { createPortal } from "react-dom"

import { NoteCard } from "@/components/notes/note-card"
import { NoteFile } from "@/components/notes/note-file"
import type { ShowEmbed, ShownEmbed } from "@/lib/editor/embeds"

let lastId = 0

/** Draws the cards of an editor. They stay in its React tree */
export function useEmbedCards(): [ReactPortal[], ShowEmbed] {
  const [cards, setCards] = useState(
    new Map<HTMLElement, { id: number; shown: ShownEmbed }>()
  )
  const show = useCallback<ShowEmbed>((element, shown) => {
    const id = ++lastId
    setCards((cards) => {
      const next = new Map(cards)
      if (shown) next.set(element, { id, shown })
      else next.delete(element)
      return next
    })
  }, [])

  const portals: ReactPortal[] = []
  for (const [element, { id, shown }] of cards) {
    const { embed, isHalf } = shown
    const card =
      "note" in embed ? (
        <NoteCard link={embed.note} isEmbed />
      ) : (
        <NoteFile link={embed.file} isHalf={isHalf} />
      )
    portals.push(createPortal(card, element, String(id)))
  }
  return [portals, show]
}
