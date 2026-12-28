import { useEffect, useRef, useState } from "react"
import {
  LoaderCircleIcon,
  MaximizeIcon,
  PauseIcon,
  PlayIcon,
  Volume2Icon,
  VolumeXIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { useFile } from "@/hooks/files"
import { useMediaPlayer } from "@/hooks/media"
import { useRelayOffline } from "@/hooks/relay"
import { canChangeVolume, useVolume, useVolumeOf } from "@/hooks/volume"
import type { ZernoVideoFile } from "@/service"
import { formatDuration, formatSize } from "@/utilities"
import { cn } from "cn"
import { Photo } from "./photo"

const HIDE_CONTROLS_MS = 2500

/** An iPhone fills the screen only with the video itself */
type PhoneVideo = HTMLVideoElement & { webkitEnterFullscreen: () => void }

export interface VideoMessageProps {
  file: ZernoVideoFile
  /** Its size, known before anything of it arrives */
  style: React.CSSProperties
}

export function VideoMessage({ file, style }: VideoMessageProps) {
  const [state] = useFile(file)
  const isOffline = useRelayOffline()
  const boxRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const player = useMediaPlayer(file, videoRef, "video")
  const { isPlaying, isLoading, at } = player
  useVolumeOf(videoRef)
  // The sender may not have known it
  const [seconds, setSeconds] = useState(file.video.seconds)
  const [isActive, wake] = useActive()

  const isStarted = isPlaying || at > 0
  const areControlsShown = !isPlaying || isActive

  const about: string[] = []
  if (seconds > 0) about.push(formatDuration(seconds))
  if (state.status === "waiting") about.push(formatSize(file.size))
  if (isLoading && isOffline) about.push("Offline")

  const toggle = () => {
    if (isPlaying) player.pause()
    else player.play()
  }

  const goFullscreen = () => {
    if (document.fullscreenEnabled) boxRef.current!.requestFullscreen()
    else (videoRef.current as PhoneVideo).webkitEnterFullscreen()
  }

  return (
    <div
      ref={boxRef}
      style={style}
      onPointerMove={wake}
      onFocus={wake}
      className="@container relative max-w-full overflow-hidden bg-black"
    >
      <video
        ref={videoRef}
        playsInline
        aria-label={file.name}
        {...player.events}
        onDurationChange={(e) => {
          const { duration } = e.currentTarget
          if (Number.isFinite(duration)) setSeconds(duration)
        }}
        onClick={(e) => {
          // The first touch only shows what can be pressed
          const isTouch =
            (e.nativeEvent as PointerEvent).pointerType === "touch"
          if (!isTouch || areControlsShown) toggle()
          wake()
        }}
        className="absolute inset-0 size-full object-contain"
      />
      {!isStarted && (
        <button
          type="button"
          aria-label={`Play ${file.name}`}
          disabled={isLoading}
          onClick={player.play}
          className="group/play absolute inset-0 cursor-pointer outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring focus-visible:after:ring-inset"
        >
          <Photo file={file.video.poster} fit="contain" hasStatus={false} />
          <span className="absolute inset-0 m-auto grid size-12 place-items-center rounded-full bg-black/65 text-white transition-colors group-hover/play:bg-black/80">
            {isLoading ? (
              <LoaderCircleIcon className="size-5 animate-spin" />
            ) : (
              <PlayIcon className="ml-0.5 size-5 fill-current" />
            )}
          </span>
          {about.length > 0 && (
            <span className="absolute bottom-2 left-2 rounded-md bg-black/65 px-1.5 py-0.5 text-xs font-medium text-white tabular-nums">
              {about.join(", ")}
            </span>
          )}
        </button>
      )}
      {isStarted && (
        <div
          className={cn(
            "dark absolute inset-x-2 bottom-2 mx-auto flex max-w-xl items-center gap-1 rounded-lg bg-black/70 p-1 text-foreground transition-opacity duration-150 has-focus-visible:opacity-100",
            !areControlsShown && "pointer-events-none opacity-0"
          )}
        >
          <Button
            // Takes the place of the large one that was pressed
            autoFocus
            variant="ghost"
            size="icon-sm"
            aria-label={isPlaying ? "Pause" : "Play"}
            onClick={toggle}
          >
            {isPlaying ? (
              <PauseIcon className="fill-current" />
            ) : (
              <PlayIcon className="fill-current" />
            )}
          </Button>
          <Slider
            aria-label="Position"
            min={0}
            max={seconds}
            step={0.1}
            value={[at]}
            onValueChange={([next]) => {
              wake()
              player.seek(next)
            }}
            className="mx-1 min-w-0 flex-1 cursor-pointer *:data-[slot=slider-track]:bg-white/25"
          />
          <span className="px-1 text-xs tabular-nums">
            {formatDuration(at)}
          </span>
          <MuteButton />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Full screen"
            onClick={() => {
              if (document.fullscreenElement) document.exitFullscreen()
              else goFullscreen()
            }}
          >
            <MaximizeIcon />
          </Button>
        </div>
      )}
    </div>
  )
}

/** Not the slider of the volume: it opens outside of what is on full screen */
function MuteButton() {
  const { volume, toggleMute } = useVolume()
  if (!canChangeVolume) return null
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={volume === 0 ? "Unmute" : "Mute"}
      onClick={toggleMute}
      className="@max-[14rem]:hidden"
    >
      {volume === 0 ? <VolumeXIcon /> : <Volume2Icon />}
    </Button>
  )
}

/** Whether the pointer moved over it a moment ago */
function useActive(): [isActive: boolean, wake: () => void] {
  const [isActive, setIsActive] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])

  const wake = () => {
    clearTimeout(timer.current)
    timer.current = window.setTimeout(
      () => setIsActive(false),
      HIDE_CONTROLS_MS
    )
    setIsActive(true)
  }
  return [isActive, wake]
}
