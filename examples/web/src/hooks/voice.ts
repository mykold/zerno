import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { toast } from "sonner"

import { setPlayingSpeed, useMediaPlayer } from "@/hooks/media"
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

/** `ref` is of an `audio` element that gets the `events` */
export function useVoicePlayer(
  file: ZernoVoiceFile,
  ref: React.RefObject<HTMLAudioElement | null>
) {
  const player = useMediaPlayer(file, ref, "voice message")
  const speed = useSyncExternalStore(
    onSettingsChange,
    () => settings.voiceSpeed
  )

  const changeSpeed = () => {
    const next = (VOICE_SPEEDS.indexOf(speed) + 1) % VOICE_SPEEDS.length
    changeSettings({ voiceSpeed: VOICE_SPEEDS[next] })
    setPlayingSpeed(VOICE_SPEEDS[next])
  }

  const events: typeof player.events = {
    ...player.events,
    onPlay: (e) => {
      e.currentTarget.playbackRate = speed
      player.events.onPlay!(e)
    },
  }

  return { ...player, events, speed, changeSpeed }
}
