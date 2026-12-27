import { useRef } from "react"
import {
  CalendarIcon,
  ChartBarIcon,
  Columns3Icon,
  FileIcon,
  NotebookPenIcon,
  PaperclipIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

export interface AddMenuProps {
  onFiles: () => void
  onNote: () => void
  onBoard: () => void
  onPoll?: () => void
  onEvent?: () => void
}

/** What a message can have besides text */
export function AddMenu({
  onFiles,
  onNote,
  onBoard,
  onPoll,
  onEvent,
}: AddMenuProps) {
  // What was picked takes the focus, without a pick it goes back to the button
  const isPickedRef = useRef(false)
  const pick = (action: () => void) => () => {
    isPickedRef.current = true
    action()
  }

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Add"
              className="rounded-xl text-muted-foreground hover:text-foreground"
            >
              <PaperclipIcon />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="top" className="text-xs">
          Add
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent
        side="top"
        align="start"
        className="w-40"
        onCloseAutoFocus={(e) => {
          if (isPickedRef.current) e.preventDefault()
          isPickedRef.current = false
        }}
      >
        <DropdownMenuItem onSelect={pick(onFiles)}>
          <FileIcon />
          Files
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={pick(onNote)}>
          <NotebookPenIcon />
          Note
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={pick(onBoard)}>
          <Columns3Icon />
          Kanban board
        </DropdownMenuItem>
        {onPoll && (
          <DropdownMenuItem onSelect={pick(onPoll)}>
            <ChartBarIcon />
            Poll
          </DropdownMenuItem>
        )}
        {onEvent && (
          <DropdownMenuItem onSelect={pick(onEvent)}>
            <CalendarIcon />
            Event
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
