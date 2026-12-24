import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  closestCenter,
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { cn } from "cn"
import { PlusIcon } from "lucide-react"
import { toast } from "sonner"
import { useDocSelector, useGroupMembers, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { AccountAvatar } from "@/components/account-avatar"
import { BoardField } from "@/components/boards/board-field"
import { CardDialog } from "@/components/boards/card-dialog"
import { ColumnDialog, ColumnMenu } from "@/components/boards/column-menu"
import { EmojiText } from "@/components/emoji"
import { Button } from "@/components/ui/button"
import { useNames } from "@/hooks/accounts"
import {
  boardColumns,
  type BoardCard,
  type BoardColumn,
  type ZernoBoard,
  type ZernoChannel,
} from "@/service"

interface Place {
  card: string
  column: string
  index: number
}

/** The columns as they are while a card is moved */
function withMoved(columns: BoardColumn[], place: Place): BoardColumn[] {
  let moved: BoardCard | undefined
  const rest: BoardColumn[] = []
  for (const column of columns) {
    const cards = column.cards.filter((card) => {
      if (card.id !== place.card) return true
      moved = card
      return false
    })
    rest.push({ ...column, cards })
  }
  const target = rest.find(({ id }) => id === place.column)
  if (moved && target) target.cards.splice(place.index, 0, moved)
  return rest
}

function placeOf(columns: BoardColumn[], card: string): Place | undefined {
  for (const { id, cards } of columns) {
    const index = cards.findIndex((found) => found.id === card)
    if (index !== -1) return { card, column: id, index }
  }
  return undefined
}

/** The column under the pointer first, then the closest card in it */
const findTarget: CollisionDetection = (args) => {
  const all = args.droppableContainers
  const columns = all.filter(({ data }) => data.current?.isColumn)
  const inColumns = { ...args, droppableContainers: columns }
  const [column] = [...pointerWithin(inColumns), ...closestCenter(inColumns)]
  if (!column) return []
  const cards = all.filter(({ data }) => data.current?.column === column.id)
  const found = closestCenter({ ...args, droppableContainers: cards })
  return found.length > 0 ? found : [column]
}

// MARK: BoardView

export interface BoardViewProps {
  channel: DocHandle<ZernoChannel>
  board: DocHandle<ZernoBoard>
  doc: ZernoBoard
  canWrite: boolean
}

export function BoardView({ channel, board, doc, canWrite }: BoardViewProps) {
  const { service, account } = useAppContext()
  const { boards } = service
  const group = useDocSelector(channel, (d) => d.group)
  const members = useGroupMembers(group)
  const change = { board, author: account }

  const [openId, setOpenId] = useState<string>()
  // A column to rename, or a new one
  const [editing, setEditing] = useState<BoardColumn | "new">()
  const [place, setPlace] = useState<Place>()
  const [isDragging, setIsDragging] = useState(false)
  const stored = useMemo(() => boardColumns(doc), [doc])
  const columns = place ? withMoved(stored, place) : stored
  const cards = stored.flatMap(({ cards }) => cards)
  const dragged = isDragging && cards.find(({ id }) => id === place?.card)

  const run = useCallback(
    async (what: string, action: () => Promise<unknown>) => {
      try {
        await action()
      } catch (e) {
        toast.error(`Could not ${what}`, { description: (e as Error).message })
      }
    },
    []
  )

  const write =
    (path: ["title"] | ["columns", string, "name"]) =>
    (before: string, after: string) =>
      run("save the board", () =>
        boards.write({ ...change, path, before, after })
      )

  // MARK: Moving a card

  // The card stays in its new place while the change is written
  const move = async (place: Place) => {
    setPlace(place)
    await run("move the card", () => boards.moveCard({ ...change, ...place }))
    // Another card may be on its way already
    setPlace((current) => (current === place ? undefined : current))
  }

  /** From the keyboard: up and down, or to another column */
  const step = (card: string, key: string) => {
    const from = placeOf(columns, card)
    if (!from) return
    const at = columns.findIndex(({ id }) => id === from.column)
    let { index } = from
    let to = columns[at]
    if (key === "ArrowUp") index--
    if (key === "ArrowDown") index++
    if (key === "ArrowLeft") to = columns[at - 1]
    if (key === "ArrowRight") to = columns[at + 1]
    if (!to || index < 0) return
    move({ card, column: to.id, index: Math.min(index, to.cards.length) })
  }

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Held for a moment, or the board could not be scrolled
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    })
  )

  const handleDragOver = ({ active, over }: DragOverEvent) => {
    if (!over || !place) return
    const isColumn = over.data.current?.isColumn
    const column = isColumn ? over.id : over.data.current?.column
    if (!column || column === place.column) return
    let index = 0
    if (!isColumn) {
      const target = columns.find(({ id }) => id === column)!
      index = target.cards.findIndex(({ id }) => id === over.id)
      const top = active.rect.current.translated?.top ?? 0
      if (top > over.rect.top + over.rect.height / 2) index++
    }
    setPlace({ ...place, column: column as string, index })
  }

  const handleDragEnd = ({ over }: DragEndEvent) => {
    setIsDragging(false)
    if (!place) return
    const target = over && placeOf(columns, over.id as string)
    if (target?.column === place.column) move({ ...target, card: place.card })
    else move(place)
  }

  // MARK: One column on a small screen

  const list = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(0)
  const current = columns[Math.min(shown, columns.length - 1)]
  const showColumn = (index: number) =>
    list.current!.children[index].scrollIntoView({
      behavior: "smooth",
      inline: "start",
      block: "nearest",
    })

  const renderMenu = (column: BoardColumn) => (
    <ColumnMenu
      column={column}
      isFirst={column.id === columns[0].id}
      isLast={column.id === columns.at(-1)!.id}
      onRename={() => setEditing(column)}
      onAdd={() => setEditing("new")}
      onMove={(by) =>
        run("move the column", () =>
          boards.moveColumn({ ...change, column: column.id, by })
        )
      }
      onRemove={() =>
        run("delete the column", () =>
          boards.removeColumn({ ...change, column: column.id })
        )
      }
    />
  )

  return (
    <>
      <BoardField
        label="Board title"
        value={doc.title}
        canWrite={canWrite}
        placeholder="Untitled"
        className="mx-2 mt-2 shrink-0 rounded-lg bg-transparent px-2 py-1 text-lg font-semibold outline-none placeholder:text-muted-foreground focus-visible:bg-muted/60 @3xl/channel:mx-4"
        onSave={write(["title"])}
      />
      <div className="flex shrink-0 items-center gap-1 px-3 pt-1 @3xl/channel:hidden">
        <div className="scrollbar-none flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {columns.map(({ id, name, cards }, index) => (
            <Button
              key={id}
              variant={current.id === id ? "secondary" : "ghost"}
              aria-pressed={current.id === id}
              className={cn(
                "h-10 min-w-20 flex-1 gap-1.5 px-2 font-normal",
                current.id !== id && "text-muted-foreground"
              )}
              onClick={() => showColumn(index)}
            >
              <span className="truncate">
                <EmojiText text={name} />
              </span>
              <span className="text-muted-foreground tabular-nums">
                {cards.length}
              </span>
            </Button>
          ))}
        </div>
        {canWrite && renderMenu(current)}
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={findTarget}
        onDragStart={({ active }) => {
          setIsDragging(true)
          setPlace(placeOf(columns, active.id as string))
        }}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={() => {
          setIsDragging(false)
          setPlace(undefined)
        }}
      >
        <div
          ref={list}
          onScroll={(e) => {
            const { scrollLeft, clientWidth } = e.currentTarget
            setShown(Math.round(scrollLeft / clientWidth))
          }}
          className={cn(
            "flex min-h-0 flex-1 items-start overflow-x-auto @3xl/channel:gap-3 @3xl/channel:px-4 @3xl/channel:py-3",
            !isDragging && "snap-x snap-mandatory @3xl/channel:snap-none"
          )}
        >
          {columns.map((column) => (
            <Column
              key={column.id}
              column={column}
              canWrite={canWrite}
              menu={canWrite && renderMenu(column)}
              onRename={write(["columns", column.id, "name"])}
              onOpen={setOpenId}
              onStep={step}
              onAdd={async (title) => {
                let id: string | undefined
                await run("add the card", async () => {
                  id = await boards.addCard({
                    ...change,
                    column: column.id,
                    title,
                  })
                })
                return id
              }}
            />
          ))}
          {canWrite && (
            <Button
              variant="ghost"
              className="hidden shrink-0 text-muted-foreground @3xl/channel:flex"
              onClick={() => setEditing("new")}
            >
              <PlusIcon />
              Add column
            </Button>
          )}
        </div>
        <DragOverlay>
          {dragged && (
            <div className="rotate-1 rounded-lg border bg-card p-2.5 shadow-lg">
              <CardBody card={dragged} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
      <CardDialog
        board={board}
        columns={stored}
        card={cards.find(({ id }) => id === openId)}
        members={members.map(({ id }) => id)}
        canWrite={canWrite}
        onClose={() => setOpenId(undefined)}
        run={run}
      />
      {editing && (
        <ColumnDialog
          title={editing === "new" ? "Add column" : "Rename column"}
          name={editing === "new" ? "" : editing.name}
          onClose={() => setEditing(undefined)}
          onSave={(name) => {
            if (editing === "new") {
              run("add the column", () => boards.addColumn({ ...change, name }))
              return
            }
            write(["columns", editing.id, "name"])(editing.name, name)
          }}
        />
      )}
    </>
  )
}

// MARK: Column

interface ColumnProps {
  column: BoardColumn
  canWrite: boolean
  menu: React.ReactNode
  onRename: (before: string, after: string) => Promise<void>
  onOpen: (card: string) => void
  onStep: (card: string, key: string) => void
  onAdd: (title: string) => Promise<string | undefined>
}

function Column({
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
              column={id}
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
  column: string
  canWrite: boolean
  onOpen: () => void
  onStep: (key: string) => void
}

function Card({ card, column, canWrite, onOpen, onStep }: CardProps) {
  const { setNodeRef, listeners, transform, transition, isDragging } =
    useSortable({ id: card.id, data: { column }, disabled: !canWrite })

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

function CardBody({ card: { title, text, who } }: { card: BoardCard }) {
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
