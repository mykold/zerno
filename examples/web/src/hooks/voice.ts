import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { toast } from "sonner"

import { useAppContext } from "@/app-context"
import { fileUrl } from "@/lib/file-url"
import { startRecording, type VoiceRecorder } from "@/lib/voice-recorder"
import type { ZernoUnsentFile, ZernoVoiceFile } from "@/service"
import {
  changeSettings,
  onSettingsChange,
  settings,
  VOICE_SPEEDS,
} from "@/settings"

// MARK: useVoiceRecorder

/** `onLeave` gets what was being recorded when the component went away */
export function useVoiceRecorder(onLeave: (voice: ZernoUnsentFile) => void) {
  const [levels, setLevels] = useState<number[]>()
  const [isStarting, setIsStarting] = useState(false)
  const recorderRef = useRef<VoiceRecorder>(undefined)
  const isMounted = useRef(false)
  const onLeaveRef = useRef(onLeave)
  useEffect(() => {
    onLeaveRef.current = onLeave
  })

  useEffect(() => {
    isMounted.current = true
    return () => {
      isMounted.current = false
      const recorder = recorderRef.current
      recorderRef.current = undefined
      recorder?.finish().then((voice) => onLeaveRef.current(voice))
    }
  }, [])

  const start = async () => {
    setIsStarting(true)
    try {
      const recorder = await startRecording({
        onChange: setLevels,
        onFull: () => toast("A voice message cannot be longer than this"),
      })
      // Left while the browser was asking for the microphone
      if (!isMounted.current) {
        await recorder.finish()
        return
      }
      recorderRef.current = recorder
      setLevels([])
    } catch (e) {
      const { name, message } = e as Error
      toast.error("Could not start recording", {
        description:
          name === "NotAllowedError"
            ? "Allow the microphone for this site in the browser"
            : message,
      })
    }
    setIsStarting(false)
  }

  const finish = async (): Promise<ZernoUnsentFile> => {
    const recorder = recorderRef.current!
    recorderRef.current = undefined
    setLevels(undefined)
    return await recorder.finish()
  }

  return {
    /** Only while it is recording */
    levels,
    isStarting,
    start,
    finish,
  }
}

// MARK: useVoicePlayer

let playing: HTMLAudioElement | undefined

/** `ref` is of an `audio` element that gets the `events` */
export function useVoicePlayer(
  file: ZernoVoiceFile,
  ref: React.RefObject<HTMLAudioElement | null>
) {
  const { files } = useAppContext().service
  const [isPlaying, setIsPlaying] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [at, setAt] = useState(0)
  const speed = useSyncExternalStore(
    onSettingsChange,
    () => settings.voiceSpeed
  )

  const play = async () => {
    const audio = ref.current!
    setIsLoading(true)
    try {
      if (!audio.src) {
        audio.src = fileUrl(file.id, await files.load(file), file.type)
        audio.currentTime = at
      }
      // The channel may be closed by now
      if (ref.current) await audio.play()
    } catch (e) {
      // Paused before it began
      if ((e as Error).name !== "AbortError") {
        toast.error("Could not play the voice message", {
          description: (e as Error).message,
        })
      }
    }
    setIsLoading(false)
  }

  const seek = (seconds: number) => {
    setAt(seconds)
    if (ref.current!.src) ref.current!.currentTime = seconds
  }

  const changeSpeed = () => {
    const next = (VOICE_SPEEDS.indexOf(speed) + 1) % VOICE_SPEEDS.length
    changeSettings({ voiceSpeed: VOICE_SPEEDS[next] })
    if (playing) playing.playbackRate = VOICE_SPEEDS[next]
  }

  const events: React.AudioHTMLAttributes<HTMLAudioElement> = {
    onPlay: (e) => {
      if (playing !== e.currentTarget) playing?.pause()
      playing = e.currentTarget
      playing.playbackRate = speed
      setIsPlaying(true)
    },
    onPause: () => setIsPlaying(false),
    onTimeUpdate: (e) => setAt(e.currentTarget.currentTime),
    onEnded: () => seek(0),
  }

  return {
    events,
    isPlaying,
    isLoading,
    at,
    speed,
    play,
    pause: () => ref.current!.pause(),
    seek,
    changeSpeed,
  }
}
