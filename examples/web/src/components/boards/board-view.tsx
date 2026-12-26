import { useMemo, useRef, useState } from "react"
import { DndContext, DragOverlay } from "@dnd-kit/core"
import { cn } from "cn"
import { PlusIcon } from "lucide-react"
import { useDocSelector, useGroupMembers, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { CardBody, Column } from "@/components/boards/board-column"
import { BoardField } from "@/components/boards/board-field"
import { CardDialog } from "@/components/boards/card-dialog"
import { ColumnDialog, ColumnMenu } from "@/components/boards/column-menu"
import { EmojiText } from "@/components/emoji"
import { Button } from "@/components/ui/button"
import { useCardMoves } from "@/hooks/boards"
import { runChange } from "@/lib/run-change"
import {
  boardColumns,
  type BoardColumn,
  type ZernoBoard,
  type ZernoChannel,
} from "@/service"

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
  const stored = useMemo(() => boardColumns(doc), [doc])
  const cards = stored.flatMap(({ cards }) => cards)
  const { columns, draggedId, step, dndProps } = useCardMoves(stored, (place) =>
    runChange("move the card", () => boards.moveCard({ ...change, ...place }))
  )
  const dragged = cards.find(({ id }) => id === draggedId)

  const rename =
    (path: ["title"] | ["columns", string, "name"]) =>
    (before: string, after: string) =>
      runChange("save the board", () =>
        boards.write({ ...change, path, before, after })
      )

  const addCard = async (columnId: string, title: string) => {
    let id: string | undefined
    await runChange("add the card", async () => {
      id = await boards.addCard({ ...change, columnId, title })
    })
    return id
  }

  const saveColumn = (name: string) => {
    if (editing === "new") {
      runChange("add the column", () => boards.addColumn({ ...change, name }))
      return
    }
    rename(["columns", editing!.id, "name"])(editing!.name, name)
  }

  // One column at a time on a small screen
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
        runChange("move the column", () =>
          boards.moveColumn({ ...change, columnId: column.id, by })
        )
      }
      onRemove={() =>
        runChange("delete the column", () =>
          boards.removeColumn({ ...change, columnId: column.id })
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
        onSave={rename(["title"])}
      />
      <div className="flex shrink-0 items-center gap-1 px-3 pt-1 @3xl/channel:hidden">
        <ColumnTabs
          columns={columns}
          currentId={current.id}
          onSelect={showColumn}
        />
        {canWrite && renderMenu(current)}
      </div>
      <DndContext {...dndProps}>
        <div
          ref={list}
          onScroll={(e) => {
            const { scrollLeft, clientWidth } = e.currentTarget
            setShown(Math.round(scrollLeft / clientWidth))
          }}
          className={cn(
            "flex min-h-0 flex-1 items-start overflow-x-auto @3xl/channel:gap-3 @3xl/channel:px-4 @3xl/channel:py-3",
            !dragged && "snap-x snap-mandatory @3xl/channel:snap-none"
          )}
        >
          {columns.map((column) => (
            <Column
              key={column.id}
              column={column}
              canWrite={canWrite}
              menu={canWrite && renderMenu(column)}
              onRename={rename(["columns", column.id, "name"])}
              onOpen={setOpenId}
              onStep={step}
              onAdd={(title) => addCard(column.id, title)}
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
      />
      {editing && (
        <ColumnDialog
          title={editing === "new" ? "Add column" : "Rename column"}
          name={editing === "new" ? "" : editing.name}
          onClose={() => setEditing(undefined)}
          onSave={saveColumn}
        />
      )}
    </>
  )
}

// MARK: ColumnTabs

interface ColumnTabsProps {
  columns: BoardColumn[]
  currentId: string
  onSelect: (index: number) => void
}

function ColumnTabs({ columns, currentId, onSelect }: ColumnTabsProps) {
  return (
    <div className="scrollbar-none flex min-w-0 flex-1 gap-1 overflow-x-auto">
      {columns.map(({ id, name, cards }, index) => {
        const isCurrent = id === currentId
        return (
          <Button
            key={id}
            variant={isCurrent ? "secondary" : "ghost"}
            aria-pressed={isCurrent}
            className={cn(
              "h-10 min-w-20 flex-1 gap-1.5 px-2 font-normal",
              !isCurrent && "text-muted-foreground"
            )}
            onClick={() => onSelect(index)}
          >
            <span className="truncate">
              <EmojiText text={name} />
            </span>
            <span className="text-muted-foreground tabular-nums">
              {cards.length}
            </span>
          </Button>
        )
      })}
    </div>
  )
}
