import { MicIcon, SendHorizontalIcon, TextIcon, Trash2Icon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { VoiceWave } from "@/components/voice-wave"
import { canMakeText } from "@/lib/speech/speech"
import { secondsOf } from "@/lib/voice-recorder"
import { formatDuration } from "@/utilities"

const SHOWN_LEVELS = 40
// Speech is far from the loudest that a microphone can hear
const LOUD = 0.25

export interface RecordButtonProps {
  disabled: boolean
  onClick: () => void
}

export function RecordButton({ disabled, onClick }: RecordButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Record a voice message"
          disabled={disabled}
          onClick={onClick}
          className="rounded-xl text-muted-foreground hover:text-foreground"
        >
          <MicIcon />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" className="text-xs">
        Record a voice message
      </TooltipContent>
    </Tooltip>
  )
}

export interface RecordingBarProps {
  levels: number[]
  onDelete: () => void
  /** Shows its text before it is sent */
  onCheck: () => void
  onSend: () => void
}

/** Stands in place of the text while it is recording */
export function RecordingBar({
  levels,
  onDelete,
  onCheck,
  onSend,
}: RecordingBarProps) {
  const latest = levels.slice(-SHOWN_LEVELS)
  const silence = Array<number>(SHOWN_LEVELS - latest.length).fill(0)
  const bars = [...silence, ...latest].map((level) => Math.min(level / LOUD, 1))

  return (
    <div className="flex items-center gap-2 p-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Delete the recording"
        onClick={onDelete}
        className="rounded-xl text-muted-foreground hover:text-foreground"
      >
        <Trash2Icon />
      </Button>
      <span className="size-2 shrink-0 rounded-full bg-destructive" />
      <span className="min-w-0 flex-1">
        <VoiceWave bars={bars} />
      </span>
      <span
        role="timer"
        aria-label="Recording"
        className="shrink-0 text-sm text-muted-foreground tabular-nums"
      >
        {formatDuration(secondsOf(levels))}
      </span>
      {canMakeText && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Check the text first"
              onClick={onCheck}
              className="rounded-xl text-muted-foreground hover:text-foreground"
            >
              <TextIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" className="text-xs">
            Check the text first
          </TooltipContent>
        </Tooltip>
      )}
      <Button
        type="button"
        size="icon"
        aria-label="Send"
        autoFocus
        onClick={onSend}
        className="rounded-xl"
      >
        <SendHorizontalIcon />
      </Button>
    </div>
  )
}
