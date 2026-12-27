import { useRef, type KeyboardEvent } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import { useDocText } from "zerno-react"

import { useAppContext } from "@/app-context"
import { LiveInput, type LiveField } from "@/components/live-input"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import { useIsTouch } from "@/hooks/browser"
import { useMessageEditing } from "@/hooks/message-editing"
import { DRAFT_PAUSE_MS, type ZernoMessage } from "@/service"
import { Files } from "./files"

export interface MessageEditorProps {
  message: ZernoMessage
  listUrl: AutomergeUrl | undefined
}

/** Takes the place of the bubble while you edit your message */
export function MessageEditor({ message, listUrl }: MessageEditorProps) {
  const { service, workspace } = useAppContext()
  const { channelUrl, stopEditing } = useMessageEditing()
  const isTouch = useIsTouch()
  const inputRef = useRef<LiveField>(null)
  const [draft, setDraft] = useDocText(
    workspace,
    ["drafts", channelUrl, "edit", "content"],
    inputRef,
    { pause: DRAFT_PAUSE_MS }
  )

  // A message with files may lose its text
  const canSave = !!draft.trim() || !!message.files

  const handleSave = async () => {
    if (!listUrl) return
    if (!canSave) return
    stopEditing()
    try {
      await service.messages.edit({
        listUrl,
        id: message.id,
        content: draft.trim(),
      })
    } catch (e) {
      const description = (e as Error).message
      toast.error("Could not edit message", { description })
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "Escape") {
      stopEditing()
      return
    }
    if (
      isTouch ||
      e.key !== "Enter" ||
      e.shiftKey ||
      e.nativeEvent.isComposing
    ) {
      return
    }
    e.preventDefault()
    handleSave()
  }

  return (
    <Bubble variant="outline" className="max-w-[min(80%,40rem)]">
      <BubbleContent className="py-1">
        {message.files && (
          <div className="-mx-3 -mt-1 mb-1">
            <Files files={message.files} />
          </div>
        )}
        <LiveInput
          label="New text"
          ref={inputRef}
          value={draft}
          onChange={(field) => setDraft(field.value)}
          onKeyDown={handleKeyDown}
          autoFocus
          className="max-w-full text-base leading-relaxed md:text-sm"
        />
        <div className="flex gap-3">
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-muted-foreground"
            onClick={stopEditing}
          >
            <span className="pointer-coarse:hidden">escape to </span>cancel
          </Button>
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-muted-foreground"
            onClick={handleSave}
            disabled={!listUrl || !canSave}
          >
            <span className="pointer-coarse:hidden">enter to </span>save
          </Button>
        </div>
      </BubbleContent>
    </Bubble>
  )
}
