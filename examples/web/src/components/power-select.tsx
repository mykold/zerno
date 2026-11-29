import { useEffect } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { usePower } from "zerno-react"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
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
}

export function PowerSelect({ url, value, onValueChange }: PowerSelectProps) {
  const myPower = usePower(url)

  const allowed = POWERS.filter(
    (power) => myPower && myPower.level >= power.level
  )
  const highest = allowed.at(-1)?.value

  useEffect(() => {
    if (!highest) return
    onValueChange(highest)
  }, [highest, onValueChange])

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
        {POWERS.map((power) => (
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
