import { useState } from "react"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  EllipsisIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import type { BoardColumn } from "@/service"

export interface ColumnMenuProps {
  column: BoardColumn
  isFirst: boolean
  isLast: boolean
  onRename: () => void
  onAdd: () => void
  onMove: (by: 1 | -1) => void
  onRemove: () => void
}

export function ColumnMenu({
  column,
  isFirst,
  isLast,
  onRename,
  onAdd,
  onMove,
  onRemove,
}: ColumnMenuProps) {
  const isOnly = isFirst && isLast
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`More for ${column.name}`}
          className="shrink-0 text-muted-foreground"
        >
          <EllipsisIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onSelect={onRename}>
          <PencilIcon />
          Rename
        </DropdownMenuItem>
        <DropdownMenuItem disabled={isFirst} onSelect={() => onMove(-1)}>
          <ArrowLeftIcon />
          Move left
        </DropdownMenuItem>
        <DropdownMenuItem disabled={isLast} onSelect={() => onMove(1)}>
          <ArrowRightIcon />
          Move right
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onAdd}>
          <PlusIcon />
          Add column
        </DropdownMenuItem>
        {!isOnly && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              disabled={column.cards.length > 0}
              onSelect={onRemove}
            >
              <Trash2Icon />
              {column.cards.length > 0 ? "Delete when empty" : "Delete"}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export interface ColumnDialogProps {
  title: string
  name: string
  onClose: () => void
  onSave: (name: string) => void
}

export function ColumnDialog({
  title,
  name: oldName,
  onClose,
  onSave,
}: ColumnDialogProps) {
  const [name, setName] = useState(oldName)

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    onSave(name.trim())
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={save} className="grid gap-4">
          <Input
            data-emoji-codes
            value={name}
            onChange={(e) => setName(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Column name"
            autoComplete="off"
            autoFocus
          />
          <DialogFooter>
            <Button type="submit" disabled={!name.trim()}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
