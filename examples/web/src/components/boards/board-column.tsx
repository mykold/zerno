import { useEffect, useRef, useState } from "react"
import { useDroppable } from "@dnd-kit/core"
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { cn } from "cn"

import { AccountAvatar } from "@/components/account-avatar"
import { BoardField } from "@/components/boards/board-field"
import { EmojiText } from "@/components/emoji"
import { useNames } from "@/hooks/accounts"
import type { BoardCard, BoardColumn } from "@/service"

export interface ColumnProps {
  column: BoardColumn
  canWrite: boolean
  menu: React.ReactNode
  onRename: (before: string, after: string) => Promise<void>
  onOpen: (cardId: string) => void
  onStep: (cardId: string, key: string) => void
  onAdd: (title: string) => Promise<string | undefined>
}

export function Column({
  column: { id, name, cards },
  canWrite,
  menu,
  onRename,
  onOpen,
  onStep,
  onAdd,
}: ColumnProps) {
  const { setNodeRef } = useDroppable({ id, data: { isColumn: true } })
  const [title, setTitle] = useState("")
  const [added, setAdded] = useState<string>()
  const list = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (!added) return
    const card = list.current!.querySelector(`[data-card="${added}"]`)
    card?.scrollIntoView({ block: "nearest" })
  }, [added])

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setTitle("")
    const id = await onAdd(title.trim())
    if (id) setAdded(id)
    else setTitle(title)
  }

  return (
    <section
      ref={setNodeRef}
      aria-label={name}
      className="flex h-full w-full shrink-0 snap-start flex-col px-3 pt-2 pb-3 @3xl/channel:h-auto @3xl/channel:max-h-full @3xl/channel:w-auto @3xl/channel:max-w-90 @3xl/channel:min-w-62 @3xl/channel:flex-1 @3xl/channel:shrink-0 @3xl/channel:rounded-xl @3xl/channel:bg-muted/40 @3xl/channel:p-2"
    >
      <header className="hidden shrink-0 items-center gap-1 pb-1.5 @3xl/channel:flex">
        <BoardField
          label="Column name"
          value={name}
          canWrite={canWrite}
          required
          className="w-full min-w-0 flex-1 truncate rounded-md bg-transparent px-1.5 py-1 text-sm font-medium outline-none hover:bg-muted focus-visible:bg-muted"
          onSave={onRename}
        />
        <span className="px-1 text-sm text-muted-foreground tabular-nums">
          {cards.length}
        </span>
        {menu}
      </header>
      <SortableContext items={cards} strategy={verticalListSortingStrategy}>
        <ul
          ref={list}
          className="flex flex-col gap-1.5 overflow-y-auto not-empty:mb-1.5"
        >
          {cards.map((card) => (
            <Card
              key={card.id}
              card={card}
              columnId={id}
              canWrite={canWrite}
              onOpen={() => onOpen(card.id)}
              onStep={(key) => onStep(card.id, key)}
            />
          ))}
        </ul>
      </SortableContext>
      {canWrite && (
        <form onSubmit={add} className="shrink-0">
          <input
            data-emoji-codes
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a card"
            aria-label={`Add a card to ${name}`}
            autoComplete="off"
            enterKeyHint="done"
            className="h-9 w-full rounded-lg bg-muted/60 px-2.5 text-base outline-none placeholder:text-muted-foreground hover:bg-muted focus-visible:bg-muted md:text-sm pointer-coarse:h-11"
          />
        </form>
      )}
      {!canWrite && cards.length === 0 && (
        <p className="px-1 py-2 text-sm text-muted-foreground">No cards</p>
      )}
    </section>
  )
}

// MARK: Card

interface CardProps {
  card: BoardCard
  columnId: string
  canWrite: boolean
  onOpen: () => void
  onStep: (key: string) => void
}

function Card({ card, columnId, canWrite, onOpen, onStep }: CardProps) {
  const { setNodeRef, listeners, transform, transition, isDragging } =
    useSortable({ id: card.id, data: { columnId }, disabled: !canWrite })

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!canWrite || !e.altKey || !e.key.startsWith("Arrow")) return
    e.preventDefault()
    onStep(e.key)
  }

  return (
    <li
      ref={setNodeRef}
      {...listeners}
      data-card={card.id}
      style={{
        transform: transform ? `translateY(${transform.y}px)` : undefined,
        transition,
      }}
      className={cn(
        "shrink-0 select-none [-webkit-touch-callout:none]",
        isDragging && "opacity-40"
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        onKeyDown={handleKeyDown}
        className="block w-full cursor-pointer rounded-lg border bg-card p-2.5 text-left outline-none hover:border-ring/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <CardBody card={card} />
      </button>
    </li>
  )
}

export function CardBody({ card: { title, text, who } }: { card: BoardCard }) {
  const nameOf = useNames()
  return (
    <>
      <span className="block text-sm font-medium wrap-anywhere">
        <EmojiText text={title} />
      </span>
      {text && (
        <span className="block truncate text-xs text-muted-foreground">
          <EmojiText text={text} />
        </span>
      )}
      {who && (
        <span className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
          <AccountAvatar id={who} className="size-5" />
          <span className="truncate">
            <EmojiText text={nameOf(who)} />
          </span>
        </span>
      )}
    </>
  )
}
