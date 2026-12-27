import { useRef, useState, type KeyboardEvent, type SubmitEvent } from "react"
import { flushSync } from "react-dom"
import { PlusIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import type { ZernoPoll } from "@/service"

const MAX_OPTIONS = 10
const EMPTY = { question: "", options: ["", ""], multiple: false }

export interface NewPollDialogProps {
  open: boolean
  setOpen: (open: boolean) => void
  /** Whether it was sent */
  onSend: (question: string, poll: ZernoPoll) => Promise<boolean>
}

/** Closing it keeps what was typed */
export function NewPollDialog({ open, setOpen, onSend }: NewPollDialogProps) {
  const [draft, setDraft] = useState(EMPTY)
  const [isSending, setIsSending] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  const question = draft.question.trim()
  const options: string[] = []
  for (const option of draft.options) {
    if (option.trim()) options.push(option.trim())
  }
  const canSend = !!question && options.length >= 2 && !isSending

  const setOption = (index: number, text: string) =>
    setDraft({ ...draft, options: draft.options.with(index, text) })
  const removeOption = (index: number) =>
    setDraft({ ...draft, options: draft.options.toSpliced(index, 1) })

  const focusOption = (index: number) =>
    listRef.current!.querySelectorAll("input")[index].focus()
  const addOption = () => {
    // Rendered at once: the next key already belongs to the new field
    flushSync(() => setDraft({ ...draft, options: [...draft.options, ""] }))
    focusOption(draft.options.length)
  }

  // Enter goes to the next field, Ctrl+Enter sends
  const handleKeyDown = (e: KeyboardEvent, next: number) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return
    if (e.ctrlKey || e.metaKey) return
    e.preventDefault()
    if (next < draft.options.length) focusOption(next)
    else if (draft.options[next - 1].trim() && next < MAX_OPTIONS) addOption()
  }

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault()
    if (!canSend) return
    setIsSending(true)
    const isSent = await onSend(question, { options, multiple: draft.multiple })
    setIsSending(false)
    if (!isSent) return
    setDraft(EMPTY)
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[calc(var(--visible-height,100dvh)*0.9)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New poll</DialogTitle>
          <DialogDescription>
            Everyone in the channel sees who voted for what.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return
            e.preventDefault()
            e.currentTarget.requestSubmit()
          }}
          className="space-y-4"
        >
          <Input
            data-emoji-codes
            autoFocus
            value={draft.question}
            maxLength={300}
            onChange={(e) => setDraft({ ...draft, question: e.target.value })}
            onKeyDown={(e) => handleKeyDown(e, 0)}
            placeholder="Question"
            aria-label="Question"
            autoComplete="off"
          />
          <div ref={listRef} className="space-y-2">
            {draft.options.map((option, index) => (
              <div key={index} className="flex items-center gap-1">
                <Input
                  data-emoji-codes
                  value={option}
                  maxLength={100}
                  onChange={(e) => setOption(index, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(e, index + 1)}
                  placeholder={`Option ${index + 1}`}
                  aria-label={`Option ${index + 1}`}
                  autoComplete="off"
                />
                {draft.options.length > 2 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove option ${index + 1}`}
                    onClick={() => removeOption(index)}
                    className="text-muted-foreground"
                  >
                    <XIcon />
                  </Button>
                )}
              </div>
            ))}
            {draft.options.length < MAX_OPTIONS && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={addOption}
                className="text-muted-foreground"
              >
                <PlusIcon />
                Add option
              </Button>
            )}
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="poll-multiple">Multiple answers</Label>
            <Switch
              id="poll-multiple"
              checked={draft.multiple}
              onCheckedChange={(multiple) => setDraft({ ...draft, multiple })}
            />
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!canSend}>
              Send
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
