import { useState } from "react"
import { Volume1Icon, Volume2Icon, VolumeXIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Slider } from "@/components/ui/slider"
import { canChangeVolume, useVolume } from "@/hooks/volume"
import { cn } from "cn"

export function VolumeButton({ className }: { className?: string }) {
  const { volume, change, toggleMute } = useVolume()
  const [isOpen, setIsOpen] = useState(false)
  if (!canChangeVolume) return null

  let Icon = Volume2Icon
  if (volume === 0) Icon = VolumeXIcon
  else if (volume < 50) Icon = Volume1Icon

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Volume ${volume}%`}
          className={cn("shrink-0 text-muted-foreground", className)}
        >
          <Icon className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        // Nothing outside of what is on full screen can be seen
        container={document.fullscreenElement}
        aria-label="Volume"
        className="w-56 flex-row items-center gap-2 p-2"
      >
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={volume === 0 ? "Unmute" : "Mute"}
          onClick={toggleMute}
          className="shrink-0"
        >
          <Icon />
        </Button>
        <Slider
          aria-label="Volume"
          value={[volume]}
          onValueChange={([next]) => change(next)}
        />
        <span className="w-10 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
          {volume}%
        </span>
      </PopoverContent>
    </Popover>
  )
}
