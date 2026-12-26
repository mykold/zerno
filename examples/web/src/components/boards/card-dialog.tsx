import { Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import type { DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { AccountAvatar } from "@/components/account-avatar"
import { BoardField } from "@/components/boards/board-field"
import { EmojiText } from "@/components/emoji"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useNames } from "@/hooks/accounts"
import { runChange } from "@/lib/run-change"
import type { BoardCard, BoardColumn, ZernoBoard } from "@/service"
import { formatAgo, formatDateTime } from "@/utilities"

const FIELD =
  "w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"

export interface CardDialogProps {
  board: DocHandle<ZernoBoard>
  columns: BoardColumn[]
  /** `undefined` while none is open */
  card: BoardCard | undefined
  members: string[] /* Account ids */
  canWrite: boolean
  onClose: () => void
}

export function CardDialog({ card, onClose, ...props }: CardDialogProps) {
  return (
    <Dialog open={!!card} onOpenChange={(open) => !open && onClose()}>
      {card && <Content {...props} key={card.id} card={card} close={onClose} />}
    </Dialog>
  )
}

type ContentProps = Omit<CardDialogProps, "card" | "onClose"> & {
  card: BoardCard
  close: () => void
}

function Content({
  board,
  columns,
  card,
  members,
  canWrite,
  close,
}: ContentProps) {
  const { service, account } = useAppContext()
  const { boards } = service
  const nameOf = useNames()
  const change = { board, author: account, cardId: card.id }
  const people = new Set(canWrite ? members : [])
  if (card.who) people.add(card.who)
  const column = columns.find(({ cards }) =>
    cards.some(({ id }) => id === card.id)
  )

  const write = (field: "title" | "text") => (before: string, after: string) =>
    runChange("save the card", () =>
      boards.write({
        ...change,
        path: ["cards", card.id, field],
        before,
        after,
      })
    )

  const move = (columnId: string) => {
    if (!columnId) return
    const { cards } = columns.find(({ id }) => id === columnId)!
    runChange("move the card", () =>
      boards.moveCard({ ...change, columnId, index: cards.length })
    )
  }

  const remove = async () => {
    close()
    await runChange("delete the card", async () => {
      await boards.removeCard(change)
      const undo = () =>
        runChange("bring the card back", () =>
          boards.bringBackCard({ ...change, card })
        )
      toast(`Deleted "${card.title}"`, {
        action: { label: "Undo", onClick: undo },
      })
    })
  }

  return (
    <DialogContent
      aria-describedby={undefined}
      className="max-h-[90dvh] overflow-y-auto"
      // The first field would open the keyboard of a phone
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        ;(e.currentTarget as HTMLElement).focus()
      }}
    >
      <DialogTitle className="text-sm font-normal text-muted-foreground">
        Card
      </DialogTitle>
      <div className="grid gap-2">
        <BoardField
          label="Title"
          value={card.title}
          canWrite={canWrite}
          required
          className={`${FIELD} font-medium`}
          onSave={write("title")}
        />
        {(canWrite || card.text) && (
          <BoardField
            label="Description"
            value={card.text}
            canWrite={canWrite}
            multiline
            placeholder="Description"
            className={`${FIELD} field-sizing-content max-h-60 min-h-20 resize-none`}
            onSave={write("text")}
          />
        )}
      </div>
      {(canWrite ? people.size > 1 : people.size > 0) && (
        <section className="grid gap-1.5" aria-label="Who does it">
          <h3 className="text-xs text-muted-foreground">Who does it</h3>
          <ToggleGroup
            type="single"
            variant="outline"
            disabled={!canWrite}
            value={card.who ?? ""}
            onValueChange={(who) =>
              runChange("save the card", () =>
                boards.assign({ ...change, who: who || undefined })
              )
            }
            className="max-h-40 w-full flex-wrap justify-start gap-1.5 overflow-y-auto"
          >
            {[...people].map((id) => (
              <ToggleGroupItem
                key={id}
                value={id}
                className="max-w-full gap-1.5 data-[state=on]:border-ring pointer-coarse:h-10"
              >
                <AccountAvatar id={id} className="size-5" />
                <span className="truncate">
                  <EmojiText text={nameOf(id)} />
                </span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
      )}
      {canWrite && (
        <section className="grid gap-1.5" aria-label="Move to">
          <h3 className="text-xs text-muted-foreground">Move to</h3>
          <ToggleGroup
            type="single"
            variant="outline"
            value={column?.id ?? ""}
            onValueChange={move}
            className="w-full flex-wrap justify-start gap-1.5"
          >
            {columns.map(({ id, name }) => (
              <ToggleGroupItem
                key={id}
                value={id}
                className="max-w-full data-[state=on]:border-ring pointer-coarse:h-10"
              >
                <span className="truncate">
                  <EmojiText text={name} />
                </span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
      )}
      <div className="flex min-h-8 items-center justify-between gap-3">
        <p
          className="min-w-0 truncate text-xs text-muted-foreground"
          title={formatDateTime(card.created)}
        >
          Added {formatAgo(card.created)} by{" "}
          {card.author === account ? "you" : nameOf(card.author)}
        </p>
        {canWrite && (
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={remove}
          >
            <Trash2Icon />
            Delete
          </Button>
        )}
      </div>
    </DialogContent>
  )
}
