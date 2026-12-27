import { useState, type SubmitEvent } from "react"
import { SendHorizontalIcon } from "lucide-react"
import type { AutomergeUrl } from "zerno-core"

import { OtherZones } from "@/components/events/other-zones"
import { PhotoField, type EventPhoto } from "@/components/events/photo-field"
import { DayField, TimeField } from "@/components/events/when-fields"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { dayOf, startOf, type EventDetails, type ZernoWhen } from "@/service"
import { formatTime, parseClock } from "@/utilities"

/** What the form gives, a picked photo is not stored yet */
export type EventDraft = Omit<EventDetails, "photo"> & { photo?: EventPhoto }

interface Fields {
  title: string
  day: string
  time: string
  place: string
  photo?: EventPhoto
}

const EMPTY: Fields = { title: "", day: "", time: "", place: "" }

function toFields({ title, place, when, photo }: EventDetails): Fields {
  if ("day" in when) return { title, place, photo, day: when.day, time: "" }
  const start = startOf(when)
  const time = formatTime(when.at)
  return { title, place, photo, day: dayOf(start), time }
}

export interface EventDialogProps {
  channelUrl: AutomergeUrl
  open: boolean
  setOpen: (open: boolean) => void
  /** What to change, a new event without it */
  event?: EventDetails
  /** Whether it was saved */
  onSave: (details: EventDraft) => Promise<boolean>
}

/** Closing it keeps what was typed for a new event */
export function EventDialog({
  channelUrl,
  open,
  setOpen,
  event,
  onSave,
}: EventDialogProps) {
  const [draft, setDraft] = useState<Fields>()
  const saved = event ? toFields(event) : EMPTY

  const handleOpenChange = (open: boolean) => {
    if (event) setDraft(undefined)
    setOpen(open)
  }
  const save = async (details: EventDraft) => {
    if (!(await onSave(details))) return
    setDraft(undefined)
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[calc(var(--visible-height,100dvh)*0.9)] overflow-y-auto"
      >
        <DialogTitle>{event ? "Edit event" : "New event"}</DialogTitle>
        <EventForm
          channelUrl={channelUrl}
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
  channelUrl: AutomergeUrl
  fields: Fields
  setFields: (fields: Fields) => void
  isNew: boolean
  onSave: (details: EventDraft) => Promise<void>
}

function EventForm({
  channelUrl,
  fields,
  setFields,
  isNew,
  onSave,
}: EventFormProps) {
  const [isSaving, setIsSaving] = useState(false)
  const { day, photo } = fields
  const time = parseClock(fields.time)
  const title = fields.title.trim()
  const canSave = !!title && !!day && time !== undefined && !isSaving

  let when: ZernoWhen = { day }
  if (day && time) when = { at: new Date(`${day}T${time}`).getTime() }

  const inputProps = (name: "title" | "place") => ({
    id: `event-${name}`,
    value: fields[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setFields({ ...fields, [name]: e.target.value }),
    autoComplete: "off",
    "data-emoji-codes": true,
  })

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault()
    if (!canSave) return
    setIsSaving(true)
    await onSave({ title, place: fields.place.trim(), when, photo })
    setIsSaving(false)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="event-title">Name</Label>
        <Input {...inputProps("title")} autoFocus maxLength={200} />
      </div>
      <div className="flex gap-3">
        <DayField day={day} onChange={(day) => setFields({ ...fields, day })} />
        <TimeField
          text={fields.time}
          onChange={(time) => setFields({ ...fields, time })}
        />
      </div>
      {"at" in when && <OtherZones channelUrl={channelUrl} at={when.at} />}
      <div className="space-y-1.5">
        <Label htmlFor="event-place">Place, optional</Label>
        <Input {...inputProps("place")} maxLength={300} />
      </div>
      <PhotoField
        photo={photo}
        onChange={(photo) => setFields({ ...fields, photo })}
      />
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
