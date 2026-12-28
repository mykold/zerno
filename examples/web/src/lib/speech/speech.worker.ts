import { AppFiles, type FileAnswer, type FileCall } from "./app-files"
import { BrowserFiles, type ModelFiles } from "./model-files"
import {
  MODEL_VERSION,
  packOf,
  PACKS,
  SHARED_FILES,
  type LanguagePack,
} from "./packs"
import type { Heard, SpeechAnswer, SpeechRequest } from "./speech"

const SAMPLE_RATE = 16_000
// How much of it the engine takes at once
const PART = 5 * SAMPLE_RATE
// Enough to tell the language
const LANGUAGE_PART = 60 * SAMPLE_RATE
const ERROR_SIZE = 512

// MARK: Files

let files: Promise<ModelFiles> | undefined

function openFiles(inApp: boolean): Promise<ModelFiles> {
  files ??= inApp ? AppFiles.open(askPage) : BrowserFiles.open()
  return files
}

const calls = new Map<
  number,
  { resolve: (result: unknown) => void; reject: (error: Error) => void }
>()
let lastCall = 0

function askPage(file: FileCall): Promise<unknown> {
  const call = ++lastCall
  return new Promise((resolve, reject) => {
    calls.set(call, { resolve, reject })
    tell({ call, file })
  })
}

function onFileAnswer(answer: FileAnswer) {
  const asked = calls.get(answer.call)!
  calls.delete(answer.call)
  if ("error" in answer) asked.reject(answer.error)
  else asked.resolve(answer.result)
}

async function unpacked(
  files: ModelFiles,
  name: string
): Promise<Uint8Array<ArrayBuffer>> {
  const packed = (await files.read(name)).stream()
  const stream = packed.pipeThrough(new DecompressionStream("gzip"))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function download(
  name: string,
  onProgress: (bytes: number) => void
): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(`/models/${MODEL_VERSION}/${name}`)
  // Where there are no models, the page of the app is the answer
  const isPage = response.headers.get("content-type")?.includes("text/html")
  if (!response.ok || isPage) throw new Error("The server does not have it")
  const parts: Uint8Array<ArrayBuffer>[] = []
  const reader = response.body!.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    onProgress(value.length)
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer())
}

/** The faster build, where the browser can run it */
async function downloadEngine(onProgress: (bytes: number) => void) {
  const fast = await download("tinyasr-relaxed.wasm", onProgress)
  if (WebAssembly.validate(fast)) return fast
  return await download("tinyasr.wasm", () => {})
}

/** A pack that came only in part is not there */
async function packsOnDevice(files: ModelFiles): Promise<string[]> {
  const sizes = await files.sizes()
  const ids: string[] = []
  for (const { id, size } of PACKS) {
    if (sizes.get(id) === size) ids.push(id)
  }
  return ids
}

async function downloadPack(
  files: ModelFiles,
  pack: LanguagePack,
  onProgress: (bytes: number) => void
) {
  const sizes = await files.sizes()
  for (const name of SHARED_FILES) {
    if (sizes.has(name)) continue
    await files.write(name, await download(name, onProgress))
  }
  if (!sizes.has("engine")) {
    await files.write("engine", await downloadEngine(onProgress))
  }
  await files.write(pack.id, await download(pack.id, onProgress))
}

/** With the last pack goes all that they shared */
async function removePack(files: ModelFiles, id: string) {
  await files.remove(id)
  if ((await packsOnDevice(files)).length > 0) return
  for (const name of (await files.sizes()).keys()) await files.remove(name)
}

// MARK: Engine

/** The C API of tinyasr and tinylid, every number is a place in its memory */
interface Exports {
  memory: WebAssembly.Memory
  tinyasr_alloc(size: number): number
  tinyasr_dealloc(at: number, size: number): void
  tinyasr_load(
    model: number,
    modelSize: number,
    vad: number,
    vadSize: number,
    error: number,
    errorSize: number
  ): number
  tinyasr_file_new(
    model: number,
    language: number,
    beam: number,
    error: number,
    errorSize: number
  ): number
  tinyasr_file_push(file: number, samples: number, count: number): void
  tinyasr_file_finish(file: number): void
  tinyasr_file_next(file: number): number
  tinyasr_file_free(file: number): void
  tinylid_load(model: number, size: number): number
  tinylid_set_vad(model: number, vad: number, size: number): number
  tinylid_detect(
    model: number,
    samples: number,
    count: number,
    candidates: number,
    language: number,
    languageSize: number,
    probability: number
  ): number
}

interface Word {
  text: string
  /** Goes right after the one before */
  join?: boolean
}

class Engine {
  private readonly files: ModelFiles
  private readonly api: Exports
  private readonly vad: Uint8Array
  private readonly detector: number
  private readonly models = new Map<string /* LanguagePack.id */, number>()

  private constructor(
    files: ModelFiles,
    api: Exports,
    vad: Uint8Array,
    detector: Uint8Array
  ) {
    this.files = files
    this.api = api
    this.vad = vad
    this.detector = this.lend([detector], (at) =>
      api.tinylid_load(at, detector.length)
    )
    if (!this.detector) throw new Error("The languages do not load")
    this.lend([vad], (at) => api.tinylid_set_vad(this.detector, at, vad.length))
  }

  static async open(files: ModelFiles): Promise<Engine> {
    const code = await (await files.read("engine")).arrayBuffer()
    const { instance } = await WebAssembly.instantiate(code, {
      env: { now: () => performance.now() / 1000 },
    })
    return new Engine(
      files,
      instance.exports as unknown as Exports,
      await unpacked(files, "vad"),
      await unpacked(files, "language")
    )
  }

  /** Copies the bytes into its memory for the time of `run` */
  private lend<T>(values: Uint8Array[], run: (...at: number[]) => T): T {
    const places = values.map((value) => {
      const at = this.api.tinyasr_alloc(value.length)
      // The memory is another buffer each time that it has grown
      new Uint8Array(this.api.memory.buffer).set(value, at)
      return at
    })
    try {
      return run(...places)
    } finally {
      for (const [i, at] of places.entries()) {
        this.api.tinyasr_dealloc(at, values[i].length)
      }
    }
  }

  private textAt(at: number): string {
    const memory = new Uint8Array(this.api.memory.buffer)
    return new TextDecoder().decode(memory.slice(at, memory.indexOf(0, at)))
  }

  /** `undefined` when nobody speaks */
  detect(samples: Float32Array, languages: string[]): string | undefined {
    const part = samples.subarray(0, LANGUAGE_PART)
    return this.lend(
      [bytesOf(part), cText(languages.join()), new Uint8Array(32)],
      (samplesAt, candidatesAt, languageAt) => {
        const found = this.api.tinylid_detect(
          this.detector,
          samplesAt,
          part.length,
          candidatesAt,
          languageAt,
          32,
          0
        )
        return found === 1 ? this.textAt(languageAt) : undefined
      }
    )
  }

  private async model(pack: LanguagePack): Promise<number> {
    const loaded = this.models.get(pack.id)
    if (loaded) return loaded
    const bytes = await unpacked(this.files, pack.id)
    const model = this.lend(
      [bytes, this.vad, new Uint8Array(ERROR_SIZE)],
      (at, vadAt, errorAt) => {
        const model = this.api.tinyasr_load(
          at,
          bytes.length,
          vadAt,
          this.vad.length,
          errorAt,
          ERROR_SIZE
        )
        if (!model) throw new Error(this.textAt(errorAt))
        return model
      }
    )
    this.models.set(pack.id, model)
    return model
  }

  async transcribe(samples: Float32Array, language: string): Promise<string> {
    const { api } = this
    const model = await this.model(packOf(language)!)
    const file = this.lend(
      [cText(language), new Uint8Array(ERROR_SIZE)],
      (languageAt, errorAt) => {
        // The default beam
        const file = api.tinyasr_file_new(
          model,
          languageAt,
          0,
          errorAt,
          ERROR_SIZE
        )
        if (!file) throw new Error(this.textAt(errorAt))
        return file
      }
    )

    let text = ""
    const takeWords = () => {
      for (;;) {
        const at = api.tinyasr_file_next(file)
        if (!at) return
        for (const word of JSON.parse(this.textAt(at)) as Word[]) {
          text += word.join ? word.text : ` ${word.text}`
        }
      }
    }
    for (let start = 0; start < samples.length; start += PART) {
      const part = samples.subarray(start, start + PART)
      this.lend([bytesOf(part)], (at) =>
        api.tinyasr_file_push(file, at, part.length)
      )
      takeWords()
    }
    api.tinyasr_file_finish(file)
    takeWords()
    api.tinyasr_file_free(file)
    return text.trim()
  }
}

function bytesOf(samples: Float32Array): Uint8Array {
  return new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength)
}

function cText(text: string): Uint8Array {
  return new TextEncoder().encode(`${text}\0`)
}

// MARK: Answers

let engine: Promise<Engine> | undefined

async function listen(
  files: ModelFiles,
  samples: Float32Array,
  languages: string[]
): Promise<Heard> {
  engine ??= Engine.open(files)
  const opened = await engine
  const language =
    languages.length === 1 ? languages[0] : opened.detect(samples, languages)
  if (!language) return { text: "" }
  if (!(await packsOnDevice(files)).includes(packOf(language)!.id)) {
    return { missing: language }
  }
  return { text: await opened.transcribe(samples, language), language }
}

async function answer(request: SpeechRequest): Promise<unknown> {
  const files = await openFiles(request.inApp)
  switch (request.type) {
    case "list":
      return await packsOnDevice(files)
    case "download": {
      const pack = PACKS.find(({ id }) => id === request.pack)!
      let bytes = 0
      await downloadPack(files, pack, (more) => {
        bytes += more
        tell({ id: request.id, progress: Math.min(bytes / pack.size, 1) })
      })
      return
    }
    case "remove":
      await removePack(files, request.pack)
      return
    case "listen":
      return await listen(files, request.samples, request.languages)
  }
}

function tell(message: SpeechAnswer) {
  postMessage(message)
}

// One at a time: two would load the same model twice
let last: Promise<void> = Promise.resolve()

function onRequest(request: SpeechRequest) {
  last = last.then(async () => {
    try {
      tell({ id: request.id, result: await answer(request) })
    } catch (e) {
      // The next one starts anew
      files = undefined
      engine = undefined
      tell({ id: request.id, error: e as Error })
    }
  })
}

onmessage = ({ data }: MessageEvent<SpeechRequest | FileAnswer>) => {
  if ("call" in data) onFileAnswer(data)
  else onRequest(data)
}
