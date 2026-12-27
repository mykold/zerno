import { useState, type SubmitEvent } from "react"
import { SendHorizontalIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { startOf, type EventDetails, type ZernoWhen } from "@/service"

const EMPTY = { title: "", day: "", time: "", place: "" }

/** As the date and time fields of a browser have it */
function toFields({ title, place, when }: EventDetails): typeof EMPTY {
  if ("day" in when) return { title, place, day: when.day, time: "" }
  const start = startOf(when)
  const pad = (n: number) => String(n).padStart(2, "0")
  const month = pad(start.getMonth() + 1)
  return {
    title,
    place,
    day: `${start.getFullYear()}-${month}-${pad(start.getDate())}`,
    time: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
  }
}

export interface EventDialogProps {
  open: boolean
  setOpen: (open: boolean) => void
  /** What to change, a new event without it */
  event?: EventDetails
  /** Whether it was saved */
  onSave: (details: EventDetails) => Promise<boolean>
}

/** Closing it keeps what was typed for a new event */
export function EventDialog({
  open,
  setOpen,
  event,
  onSave,
}: EventDialogProps) {
  const [draft, setDraft] = useState<typeof EMPTY>()
  const saved = event ? toFields(event) : EMPTY

  const handleOpenChange = (open: boolean) => {
    if (event) setDraft(undefined)
    setOpen(open)
  }
  const save = async (details: EventDetails) => {
    if (!(await onSave(details))) return
    setDraft(undefined)
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[90dvh] overflow-y-auto"
      >
        <DialogTitle>{event ? "Edit event" : "New event"}</DialogTitle>
        <EventForm
          fields={draft ?? saved}
          setFields={setDraft}
          isNew={!event}
          onSave={save}
        />
      </DialogContent>
    </Dialog>
  )
}

interface EventFormProps {
  fields: typeof EMPTY
  setFields: (fields: typeof EMPTY) => void
  isNew: boolean
  onSave: (details: EventDetails) => Promise<void>
}

function EventForm({ fields, setFields, isNew, onSave }: EventFormProps) {
  const [isSaving, setIsSaving] = useState(false)
  const { day, time } = fields
  const title = fields.title.trim()
  const canSave = !!title && !!day && !isSaving

  const inputProps = (name: keyof typeof EMPTY) => ({
    id: `event-${name}`,
    value: fields[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setFields({ ...fields, [name]: e.target.value }),
    autoComplete: "off",
  })

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault()
    if (!canSave) return
    let when: ZernoWhen = { day }
    if (time) when = { at: new Date(`${day}T${time}`).getTime() }
    setIsSaving(true)
    await onSave({ title, place: fields.place.trim(), when })
    setIsSaving(false)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Input
        {...inputProps("title")}
        autoFocus
        maxLength={200}
        placeholder="What is it?"
        aria-label="Event title"
      />
      <div className="flex gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <Label htmlFor="event-day">Date</Label>
          <Input
            {...inputProps("day")}
            type="date"
            max="9999-12-31"
            className="dark:scheme-dark"
          />
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <Label htmlFor="event-time">Time, optional</Label>
          <Input
            {...inputProps("time")}
            type="time"
            className="dark:scheme-dark"
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="event-place">Place, optional</Label>
        <Input {...inputProps("place")} maxLength={300} />
      </div>
      <div className="flex justify-end">
        {!isNew ? (
          <Button type="submit" disabled={!canSave}>
            Save
          </Button>
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="submit"
                size="icon"
                aria-label="Send"
                disabled={!canSave}
              >
                <SendHorizontalIcon />
              </Button>
            </TooltipTrigger>
            <TooltipContent className="text-xs">Send, Enter</TooltipContent>
          </Tooltip>
        )}
      </div>
    </form>
  )
}
