import { useRef } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { LoaderCircleIcon, PauseIcon, PlayIcon, TextIcon } from "lucide-react"

import { IconAction } from "@/components/icon-action"
import { Button } from "@/components/ui/button"
import { VoiceWave } from "@/components/voice-wave"
import { VolumeButton } from "@/components/volume-button"
import { useFile } from "@/hooks/files"
import { useRelayOffline } from "@/hooks/relay"
import { useVoicePlayer } from "@/hooks/voice"
import { useVoiceText } from "@/hooks/voice-text"
import { canChangeVolume, useVolumeOf } from "@/hooks/volume"
import { canMakeText } from "@/lib/speech/speech"
import type { ZernoVoiceFile } from "@/service"
import { formatDuration } from "@/utilities"
import { VoiceText } from "./voice-text"

// The sender wrote the wave, so it is cut
const MAX_BARS = 40

export interface VoiceMessageProps {
  file: ZernoVoiceFile
  /** The list with the message, when it is yours */
  ownListUrl: AutomergeUrl | undefined
}

export function VoiceMessage({ file, ownListUrl }: VoiceMessageProps) {
  const { seconds, wave } = file.voice
  // Loads it like the other files, before it is played
  useFile(file)
  const audioRef = useRef<HTMLAudioElement>(null)
  const player = useVoicePlayer(file, audioRef)
  useVolumeOf(audioRef)
  const voiceText = useVoiceText(file, ownListUrl)
  const isOffline = useRelayOffline()

  const bars = Array.from(wave.slice(0, MAX_BARS), (byte) => byte / 255)
  let time = formatDuration(player.at || seconds)
  if (player.isLoading && isOffline) time = "Offline"

  let Icon = PlayIcon
  if (player.isPlaying) Icon = PauseIcon
  else if (player.isLoading) Icon = LoaderCircleIcon

  return (
    <div className="w-72 max-w-full">
      <div className="flex items-center gap-2 px-2.5 py-2">
        <audio ref={audioRef} {...player.events} />
        <Button
          size="icon"
          aria-label={player.isPlaying ? "Pause" : "Play voice message"}
          disabled={player.isLoading && !player.isPlaying}
          onClick={player.isPlaying ? player.pause : player.play}
          className="shrink-0 rounded-full"
        >
          <Icon
            className={
              Icon === LoaderCircleIcon ? "animate-spin" : "fill-current"
            }
          />
        </Button>
        <span className="grid min-w-0 flex-1">
          <span className="relative rounded-md has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
            <VoiceWave
              bars={bars}
              heardCount={Math.ceil((player.at / seconds) * bars.length)}
            />
            <input
              type="range"
              aria-label="Position"
              aria-valuetext={`${formatDuration(player.at)} of ${formatDuration(seconds)}`}
              min={0}
              max={seconds}
              step={0.1}
              value={player.at}
              onChange={(e) => player.seek(e.target.valueAsNumber)}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </span>
          <span className="text-xs leading-none text-muted-foreground tabular-nums">
            {time}
          </span>
        </span>
        {(canMakeText || voiceText.text) && (
          <IconAction
            label={voiceText.isOpen ? "Hide the text" : "Show the text"}
            isPressed={voiceText.isOpen}
            onClick={voiceText.toggle}
          >
            <TextIcon />
          </IconAction>
        )}
        {canChangeVolume && <VolumeButton />}
        <Button
          variant="secondary"
          size="xs"
          aria-label={`Speed ${player.speed}x`}
          onClick={player.changeSpeed}
          className="w-9 shrink-0 bg-foreground/10 tabular-nums"
        >
          {player.speed}x
        </Button>
      </div>
      {voiceText.isOpen && (
        <VoiceText voiceText={voiceText} isOwn={!!ownListUrl} />
      )}
    </div>
  )
}
