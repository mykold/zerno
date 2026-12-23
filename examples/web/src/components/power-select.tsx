import { useEffect } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useChannelPower } from "@/hooks/channels"
import { cn } from "cn"

// Every power includes the ones before it
const POWERS = [
  {
    value: "relay",
    level: 0,
    about: "Keeps and forwards the channel without reading it",
  },
  { value: "read", level: 1, about: "Relay, plus reads messages" },
  { value: "edit", level: 2, about: "Read, plus sends messages" },
  { value: "admin", level: 3, about: "Edit, plus gives and takes away powers" },
]

export interface PowerSelectProps {
  url: AutomergeUrl
  value?: string
  onValueChange: (v: string) => void
  // A person needs at least read, and rarely more than edit
  forPerson?: boolean
}

export function PowerSelect({
  url,
  value,
  onValueChange,
  forPerson,
}: PowerSelectProps) {
  const myPower = useChannelPower(url)

  const powers = forPerson ? POWERS.filter((p) => p.value !== "relay") : POWERS
  const allowed = powers.filter(
    (power) => myPower && myPower.level >= power.level
  )
  const presetValue = allowed.findLast(
    (power) => !forPerson || power.value !== "admin"
  )?.value

  useEffect(() => {
    if (!presetValue || value) return
    onValueChange(presetValue)
  }, [presetValue, value, onValueChange])

  const selected = POWERS.find((power) => power.value === value)

  return (
    <div className="grid gap-2">
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={0}
        value={value}
        onValueChange={(v) => v && onValueChange(v)}
        className="w-full"
      >
        {powers.map((power) => (
          <ToggleGroupItem
            key={power.value}
            value={power.value}
            disabled={!allowed.includes(power)}
            // Included powers stay lit next to the selected one
            className={cn(
              "flex-1",
              selected &&
                power.level < selected.level &&
                "bg-muted text-muted-foreground"
            )}
          >
            {power.value}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="text-sm text-muted-foreground">
        {selected?.about ?? "You cannot give out powers here"}
      </p>
    </div>
  )
}
