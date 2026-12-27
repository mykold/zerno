import { MAX_FILE_SIZE, type ZernoUnsentFile } from "@/service"

// Speech is clear at this, and a minute takes about 0.5 MB
const BITS_PER_SECOND = 64_000
// Without echo cancellation, which is for calls and makes a voice dull
const MICROPHONE = {
  echoCancellation: false,
  noiseSuppression: true,
  autoGainControl: true,
}
const LEVEL_MS = 100
const WAVE_BARS = 40
// What the recorder still holds when it is told to stop
const RESERVED_SIZE = 256 * 1024

// Safari before 18.4 writes only MP4
const TYPES = ["audio/webm;codecs=opus", "audio/mp4"]

/** A window without a recorder, as an old browser, keeps Send in its place */
export const canRecord =
  "MediaRecorder" in window && !!navigator.mediaDevices?.getUserMedia

export interface VoiceRecorder {
  /** Turns the microphone off */
  finish: () => Promise<ZernoUnsentFile>
}

export function secondsOf(levels: number[]): number {
  return (levels.length * LEVEL_MS) / 1000
}

/** The loudest of every part, as a part of the loudest of all */
function waveOf(levels: number[]): Uint8Array {
  const wave = new Uint8Array(WAVE_BARS)
  const loudest = Math.max(...levels, 0.01)
  for (let i = 0; i < WAVE_BARS; i++) {
    const start = Math.floor((i * levels.length) / WAVE_BARS)
    const end = Math.floor(((i + 1) * levels.length) / WAVE_BARS)
    const level = Math.max(...levels.slice(start, Math.max(end, start + 1)), 0)
    wave[i] = Math.round((level / loudest) * 255)
  }
  return wave
}

/**
 * `onChange` gets how loud it was so far, from 0 to 1, `onFull` is called when it
 * stops itself
 */
export async function startRecording(args: {
  onChange: (levels: number[]) => void
  onFull: () => void
}): Promise<VoiceRecorder> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: MICROPHONE,
  })
  const recorder = new MediaRecorder(stream, {
    mimeType: TYPES.find((type) => MediaRecorder.isTypeSupported(type)),
    audioBitsPerSecond: BITS_PER_SECOND,
  })
  // A phone call ends it too
  const stopped = new Promise((resolve) => {
    recorder.addEventListener("stop", resolve)
  })

  const parts: Blob[] = []
  let size = 0
  recorder.addEventListener("dataavailable", ({ data }) => {
    parts.push(data)
    size += data.size
    if (size < MAX_FILE_SIZE - RESERVED_SIZE) return
    if (recorder.state !== "recording") return
    recorder.stop()
    args.onFull()
  })

  const context = new AudioContext()
  const analyser = context.createAnalyser()
  context.createMediaStreamSource(stream).connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  const levels: number[] = []
  const startedAt = performance.now()
  const timer = setInterval(() => {
    if (recorder.state !== "recording") return
    analyser.getFloatTimeDomainData(samples)
    let sum = 0
    for (const sample of samples) sum += sample * sample
    const level = Math.sqrt(sum / samples.length)
    // A hidden tab is asked only once a second
    const count = Math.floor((performance.now() - startedAt) / LEVEL_MS)
    while (levels.length < count) levels.push(level)
    args.onChange([...levels])
  }, LEVEL_MS)
  recorder.start(1000)

  const finish = async () => {
    clearInterval(timer)
    if (recorder.state !== "inactive") recorder.stop()
    await stopped
    for (const track of stream.getTracks()) track.stop()
    await context.close()

    const type = recorder.mimeType.split(";")[0]
    return {
      id: crypto.randomUUID(),
      name: `Voice message.${type === "audio/mp4" ? "m4a" : "webm"}`,
      type,
      bytes: new Uint8Array(await new Blob(parts).arrayBuffer()),
      voice: { seconds: secondsOf(levels), wave: waveOf(levels) },
    }
  }
  return { finish }
}
