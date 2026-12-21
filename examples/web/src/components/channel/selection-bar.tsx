import { CopyIcon, ForwardIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useMessageSelection } from "@/hooks/message-selection"
import { cn } from "cn"

/** Covers the composer, which keeps its height so the list stays in place */
export function SelectionBar({ children }: { children: React.ReactNode }) {
  const { ids, isSelecting, clear, copySelected, forwardSelected } =
    useMessageSelection()

  return (
    <div className="grid shrink-0 grid-cols-1 *:col-start-1 *:row-start-1">
      <div className={cn(isSelecting && "invisible")}>{children}</div>
      {isSelecting && (
        <div className="self-end px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">
          <div className="flex items-center gap-1 rounded-2xl border bg-muted/40 p-1">
            <p
              aria-live="polite"
              className="min-w-0 flex-1 truncate pl-2 text-sm tabular-nums"
            >
              {ids.size} selected
            </p>
            <Button variant="ghost" className="rounded-xl" onClick={clear}>
              Cancel
            </Button>
            <Button
              variant="ghost"
              className="rounded-xl"
              onClick={copySelected}
            >
              <CopyIcon />
              Copy
            </Button>
            <Button className="rounded-xl" onClick={forwardSelected}>
              <ForwardIcon />
              Forward
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
