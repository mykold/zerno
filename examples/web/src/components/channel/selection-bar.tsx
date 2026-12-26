import type { AutomergeUrl } from "@automerge/automerge-repo"
import { BookmarkIcon, CopyIcon, ForwardIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useSavedUrl } from "@/hooks/channels"
import { useMessageSelection } from "@/hooks/message-selection"
import { useSaveMessages } from "@/hooks/messages"
import { cn } from "cn"

export interface SelectionBarProps {
  channelUrl: AutomergeUrl
  children: React.ReactNode
}

/** Covers the composer, which keeps its height so the list stays in place */
export function SelectionBar({ channelUrl, children }: SelectionBarProps) {
  const {
    ids,
    isSelecting,
    clear,
    copySelected,
    forwardSelected,
    takeSelected,
  } = useMessageSelection()
  const saveMessages = useSaveMessages(channelUrl)
  const canSave = useSavedUrl() !== channelUrl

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
            {canSave && (
              <Button
                variant="ghost"
                className="rounded-xl"
                onClick={() => saveMessages(takeSelected())}
              >
                <BookmarkIcon />
                <span className="max-sm:sr-only">Save</span>
              </Button>
            )}
            <Button
              variant="ghost"
              className="rounded-xl"
              onClick={copySelected}
            >
              <CopyIcon />
              <span className="max-sm:sr-only">Copy</span>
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
