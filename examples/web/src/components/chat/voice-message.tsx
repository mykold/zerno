import { useRef } from "react"
import { LoaderCircleIcon, PauseIcon, PlayIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { VoiceWave } from "@/components/voice-wave"
import { VolumeButton } from "@/components/volume-button"
import { useFile } from "@/hooks/files"
import { useRelayOffline } from "@/hooks/relay"
import { useVoicePlayer } from "@/hooks/voice"
import { useVolumeOf } from "@/hooks/volume"
import type { ZernoVoiceFile } from "@/service"
import { formatDuration } from "@/utilities"

// The sender wrote the wave, so it is cut
const MAX_BARS = 40

export function VoiceMessage({ file }: { file: ZernoVoiceFile }) {
  const { seconds, wave } = file.voice
  // Loads it like the other files, before it is played
  useFile(file)
  const audioRef = useRef<HTMLAudioElement>(null)
  const player = useVoicePlayer(file, audioRef)
  useVolumeOf(audioRef)
  const isOffline = useRelayOffline()

  const bars = Array.from(wave.slice(0, MAX_BARS), (byte) => byte / 255)
  let time = formatDuration(player.at || seconds)
  if (player.isLoading && isOffline) time = "Offline"

  let Icon = PlayIcon
  if (player.isPlaying) Icon = PauseIcon
  else if (player.isLoading) Icon = LoaderCircleIcon

  return (
    <div className="flex w-72 max-w-full items-center gap-2.5 px-2.5 py-2">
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
      <span className="relative min-w-0 flex-1 rounded-md has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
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
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {time}
      </span>
      <VolumeButton />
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
  )
}
