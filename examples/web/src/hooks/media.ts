import { useState } from "react"
import { toast } from "sonner"

import { useAppContext } from "@/app-context"
import { useDownloadFile, useFileSource, useLoadFile } from "@/hooks/files"
import { fileUrl } from "@/lib/file-url"
import { streamUrl } from "@/lib/stream-file"
import { isLarge, type ZernoFile } from "@/service"

// MARK: useMediaPlayer

/** Only one thing plays in the app at a time */
let playing: HTMLMediaElement | undefined

export function setPlayingSpeed(speed: number) {
  if (playing instanceof HTMLAudioElement) playing.playbackRate = speed
}

/** `ref` is of an `audio` or `video` element that gets the `events` */
export function useMediaPlayer<T extends HTMLMediaElement>(
  file: ZernoFile,
  ref: React.RefObject<T | null>,
  /** What it is in the text of an error */
  what: string
) {
  const { largeFiles } = useAppContext().service
  const load = useLoadFile()
  const source = useFileSource()
  const download = useDownloadFile()
  const [isPlaying, setIsPlaying] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [at, setAt] = useState(0)

  /** A large file plays while it loads, where the browser lets it */
  const urlOf = async () => {
    if (isLarge(file)) {
      const url = streamUrl(file, await largeFiles.reader(file, source))
      if (url) return url
    }
    return fileUrl(file.id, await load(file), file.type)
  }

  const askOthers = () => {
    toast(`Nobody who has the ${what} is online`, {
      description: "It comes once someone who has it opens Zerno.",
    })
    load(file).catch((e: Error) => {
      if (e.name !== "AbortError") console.error(e)
    })
  }

  const play = async () => {
    const media = ref.current!
    setIsLoading(true)
    try {
      if (!media.src) {
        media.src = await urlOf()
        media.currentTime = at
      }
      // The channel may be closed by now
      if (ref.current) await media.play()
    } catch (e) {
      const { name, message } = e as Error
      const isLost =
        name === "NotSupportedError" &&
        isLarge(file) &&
        !(await largeFiles.isAvailable(file, source?.channel).catch(() => true))
      if (isLost) askOthers()
      else if (name === "NotSupportedError") {
        toast.error(`This browser cannot play the ${what}`, {
          action: { label: "Download", onClick: () => download(file) },
        })
      } else if (name !== "AbortError" && name !== "NotAllowedError") {
        // Those are a pause before it began, and a phone that wants another
        // tap after a long loading
        toast.error(`Could not play the ${what}`, { description: message })
      }
    }
    setIsLoading(false)
  }

  const seek = (seconds: number) => {
    setAt(seconds)
    if (ref.current!.src) ref.current!.currentTime = seconds
  }

  const events: React.MediaHTMLAttributes<T> = {
    onPlay: (e) => {
      if (playing !== e.currentTarget) playing?.pause()
      playing = e.currentTarget
      setIsPlaying(true)
    },
    onPause: () => setIsPlaying(false),
    onTimeUpdate: (e) => setAt(e.currentTarget.currentTime),
    onEnded: () => seek(0),
    // Or it would stay broken when the connection is back
    onError: (e) => {
      if (isLarge(file)) e.currentTarget.removeAttribute("src")
    },
  }

  return {
    events,
    isPlaying,
    isLoading,
    at,
    play,
    pause: () => ref.current!.pause(),
    seek,
  }
}
