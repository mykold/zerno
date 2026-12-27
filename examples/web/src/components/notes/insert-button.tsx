import { useRef, useState } from "react"
import { PlusIcon } from "lucide-react"

import {
  InsertList,
  type InsertListProps,
  type InsertSource,
} from "@/components/notes/insert-list"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { useIsTouch } from "@/hooks/browser"

// With fewer all of them are in sight
const SEARCH_FROM = 8

export interface InsertButtonProps extends InsertSource {
  onInsert: InsertListProps["onInsert"]
}

/** The same as typing a `/`, for a finger and a mouse */
export function InsertButton({ onInsert, ...source }: InsertButtonProps) {
  const isTouch = useIsTouch()
  const [isOpen, setIsOpen] = useState(false)

  const button = (
    <Button
      variant="secondary"
      size="sm"
      className="text-foreground pointer-coarse:h-10 pointer-coarse:px-3"
    >
      <PlusIcon />
      Insert
    </Button>
  )
  const search = (
    <InsertSearch
      {...source}
      onInsert={(what) => {
        setIsOpen(false)
        onInsert(what)
      }}
    />
  )

  if (isTouch) {
    return (
      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetTrigger asChild>{button}</SheetTrigger>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          className="max-h-[75dvh] gap-1 rounded-t-xl p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        >
          <SheetTitle className="sr-only">Insert</SheetTitle>
          {search}
        </SheetContent>
      </Sheet>
    )
  }
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>{button}</PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="max-h-96 gap-1 p-1"
        // The text has the focus when something was inserted
        onCloseAutoFocus={(e) => {
          if (document.activeElement !== document.body) e.preventDefault()
        }}
      >
        {search}
      </PopoverContent>
    </Popover>
  )
}

function InsertSearch(props: InsertButtonProps) {
  const [query, setQuery] = useState("")
  const onKey = useRef<(key: string) => boolean>(null)

  return (
    <div
      tabIndex={-1}
      className="flex min-h-0 flex-col gap-1 outline-none"
      onKeyDown={(e) => {
        if (e.key !== "Tab" && onKey.current!(e.key)) e.preventDefault()
      }}
    >
      {Object.keys(props.notes).length > SEARCH_FROM && (
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search"
          aria-label="Search"
        />
      )}
      <InsertList {...props} query={query.trim()} ref={onKey} />
    </div>
  )
}
