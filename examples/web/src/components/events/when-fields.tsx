import { lazy, Suspense, useState } from "react"
import { CalendarIcon, ClockIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { dayOf, startOf } from "@/service"
import { settings } from "@/settings"
import { formatClock, formatHour, formatWhen, parseClock } from "@/utilities"
import { cn } from "cn"

const Calendar = lazy(async () => ({
  default: (await import("@/components/ui/calendar")).Calendar,
}))

const MINUTE_STEP = 5

const pad = (n: number) => String(n).padStart(2, "0")

// MARK: DayField

export interface DayFieldProps {
  day: string /* 2027-01-09, or empty */
  onChange: (day: string) => void
}

export function DayField({ day, onChange }: DayFieldProps) {
  const [isOpen, setIsOpen] = useState(false)
  const selected = day ? startOf({ day }) : undefined

  return (
    <div className="min-w-0 flex-1 space-y-1.5">
      <Label htmlFor="event-day">Date</Label>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <Button
            id="event-day"
            type="button"
            variant="outline"
            className={cn(
              "w-full justify-start font-normal",
              !day && "text-muted-foreground"
            )}
          >
            <CalendarIcon className="text-muted-foreground" />
            <span className="truncate">
              {day ? formatWhen({ day }) : "Pick a date"}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <Suspense fallback={<Skeleton className="m-2 h-66 w-56" />}>
            <Calendar
              mode="single"
              required
              autoFocus
              selected={selected}
              defaultMonth={selected}
              weekStartsOn={settings.dateOrder === "day" ? 1 : 0}
              onSelect={(date: Date) => {
                onChange(dayOf(date))
                setIsOpen(false)
              }}
              className="[--cell-size:--spacing(8)]"
            />
          </Suspense>
        </PopoverContent>
      </Popover>
    </div>
  )
}

// MARK: TimeField

const HOURS = Array.from({ length: 24 }, (_, hour) => pad(hour))
const MINUTES = Array.from({ length: 12 }, (_, i) => pad(i * MINUTE_STEP))

export interface TimeFieldProps {
  text: string /* As it is typed, `parseClock` reads it */
  onChange: (text: string) => void
}

/** Any minute can be typed, the common ones are a press away */
export function TimeField({ text, onChange }: TimeFieldProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [isTyping, setIsTyping] = useState(false)
  const time = parseClock(text)
  const [hour = "", minute = ""] = time ? time.split(":") : []

  const handleBlur = () => {
    setIsTyping(false)
    if (time) onChange(formatClock(time))
  }
  const changeHour = (hour: string) => {
    if (hour) onChange(formatClock(`${hour}:${minute || "00"}`))
  }
  // Pressing the chosen one again agrees with it
  const changeMinute = (picked: string) => {
    onChange(formatClock(`${hour}:${picked || minute}`))
    setIsOpen(false)
  }
  const clear = () => {
    onChange("")
    setIsOpen(false)
  }

  return (
    <div className="min-w-0 flex-1 space-y-1.5">
      <Label htmlFor="event-time">Time, optional</Label>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverAnchor asChild>
          <InputGroup>
            <InputGroupInput
              id="event-time"
              value={text}
              onChange={(e) => onChange(e.target.value)}
              onFocus={() => setIsTyping(true)}
              onBlur={handleBlur}
              // "2359" is enough, the digits of a phone have no colon
              inputMode={settings.clock === 24 ? "numeric" : "text"}
              placeholder={formatClock("19:30")}
              aria-invalid={time === undefined && !isTyping}
              autoComplete="off"
              className="tabular-nums"
            />
            <InputGroupAddon align="inline-end">
              <PopoverTrigger asChild>
                <InputGroupButton size="icon-xs" aria-label="Pick a time">
                  <ClockIcon />
                </InputGroupButton>
              </PopoverTrigger>
            </InputGroupAddon>
          </InputGroup>
        </PopoverAnchor>
        <PopoverContent align="end" className="w-auto gap-2">
          <TimeGrid
            label="Hour"
            value={hour}
            options={HOURS}
            show={formatHour}
            onChange={changeHour}
          />
          <Separator />
          <TimeGrid
            label="Minutes"
            value={minute}
            options={MINUTES}
            show={(minute) => `:${minute}`}
            onChange={changeMinute}
            disabled={!hour}
          />
          {text && (
            <Button type="button" variant="ghost" size="sm" onClick={clear}>
              No time
            </Button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  )
}

interface TimeGridProps {
  label: string
  value: string
  options: string[]
  show: (option: string) => string
  onChange: (option: string) => void
  disabled?: boolean
}

function TimeGrid({
  label,
  value,
  options,
  show,
  onChange,
  disabled,
}: TimeGridProps) {
  return (
    <ToggleGroup
      type="single"
      size="sm"
      spacing={1}
      aria-label={label}
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      className="grid grid-cols-6"
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option}
          value={option}
          className="h-8 w-11 min-w-0 px-0 font-normal tabular-nums data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
        >
          {show(option)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
