import type { AutomergeUrl } from "@automerge/automerge-repo"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useAllowedPowers } from "@/hooks/channels"
import { POWERS } from "@/lib/powers"
import { cn } from "cn"

export interface PowerSelectProps {
  channelUrl: AutomergeUrl
  value?: string
  onValueChange: (v: string) => void
  // A person needs at least read, and rarely more than edit
  forPerson?: boolean
}

export function PowerSelect({
  channelUrl,
  value,
  onValueChange,
  forPerson,
}: PowerSelectProps) {
  const allowed = useAllowedPowers(channelUrl)
  const powers = forPerson ? POWERS.filter((p) => p.value !== "relay") : POWERS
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
