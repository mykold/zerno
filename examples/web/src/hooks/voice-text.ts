import { useEffect, useState, useSyncExternalStore } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"

import { useAppContext } from "@/app-context"
import {
  packOf,
  PACKS,
  possibleLanguages,
  SHARED_SIZE,
  type LanguagePack,
} from "@/lib/speech/packs"
import {
  canMakeText,
  downloadPack,
  packsOnDevice,
  removePack,
  textOf,
} from "@/lib/speech/speech"
import type { ZernoUnsentFile, ZernoVoiceFile } from "@/service"
import { changeSettings, settings } from "@/settings"

// MARK: useLanguagePacks

export interface LanguagePacks {
  /** On this device, `undefined` until that is known */
  own?: LanguagePack[]
  /** How far each one is, from 0 to 1 */
  downloading: ReadonlyMap<string /* LanguagePack.id */, number>
}

let packs: LanguagePacks = { downloading: new Map() }
const listeners = new Set<() => void>()

function change(changes: Partial<LanguagePacks>) {
  packs = { ...packs, ...changes }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

async function readPacks(): Promise<LanguagePack[]> {
  const ids = await packsOnDevice()
  const own = PACKS.filter(({ id }) => ids.includes(id))
  change({ own })
  return own
}

/** `false` when it did not come, which is told */
export async function getPack(pack: LanguagePack): Promise<boolean> {
  const show = (part: number | undefined) => {
    const downloading = new Map(packs.downloading)
    if (part === undefined) downloading.delete(pack.id)
    else downloading.set(pack.id, part)
    change({ downloading })
  }
  if (packs.downloading.has(pack.id)) return false
  show(0)
  try {
    await downloadPack(pack, show)
    await readPacks()
    return true
  } catch (e) {
    const description = (e as Error).message
    toast.error("Could not download the languages", { description })
    return false
  } finally {
    show(undefined)
  }
}

export async function forgetPack(pack: LanguagePack) {
  try {
    await removePack(pack)
    await readPacks()
  } catch (e) {
    const description = (e as Error).message
    toast.error("Could not remove the languages", { description })
  }
}

export function useLanguagePacks(): LanguagePacks {
  useEffect(() => {
    if (!packs.own) readPacks().catch(console.error)
  }, [])
  return useSyncExternalStore(subscribe, () => packs)
}

/** What the download takes, in bytes */
export function downloadSize(chosen: LanguagePack[]): number {
  if (chosen.length === 0) return 0
  let size = packs.own?.length ? 0 : SHARED_SIZE
  for (const pack of chosen) size += pack.size
  return size
}

// MARK: useLanguagesDialog

interface LanguagesDialogState {
  isOpen: boolean
  /** Once there is a pack */
  onReady?: () => void
}

let dialog: LanguagesDialogState = { isOpen: false }

export function showLanguages(onReady?: () => void) {
  dialog = { isOpen: true, onReady }
  for (const listener of listeners) listener()
}

export function closeLanguages() {
  dialog = { isOpen: false }
  for (const listener of listeners) listener()
}

export function useLanguagesDialog(): LanguagesDialogState {
  return useSyncExternalStore(subscribe, () => dialog)
}

// MARK: useSpokenText

export type SpokenTextState =
  | { status: "making" }
  | { status: "missing"; language: string }
  | { status: "silent" }

/** Makes the text of a sound, asks for the languages when there are none */
export function useSpokenText(args: {
  load: () => Promise<Blob>
  onText: (text: string, language: string) => void
  /** What you said yourself */
  isOwn: boolean
}) {
  const [state, setState] = useState<SpokenTextState>()

  const make = async (language?: string) => {
    try {
      const own = packs.own ?? (await readPacks())
      if (own.length === 0) {
        showLanguages(() => make(language))
        return
      }
      setState({ status: "making" })
      const languages = language
        ? [language]
        : possibleLanguages(settings.spokenLanguage)
      const heard = await textOf(await args.load(), languages)
      if ("missing" in heard) {
        setState({ status: "missing", language: heard.missing })
      } else if (!heard.text) {
        setState({ status: "silent" })
      } else {
        args.onText(heard.text, heard.language!)
        setState(undefined)
      }
    } catch (e) {
      setState(undefined)
      const description = (e as Error).message
      toast.error("Could not make the text", { description })
    }
  }

  const download = async (language: string) => {
    const pack = packOf(language)!
    // It could have come from the settings since
    if (packs.own?.includes(pack) || (await getPack(pack))) await make(language)
  }

  /** The next ones are heard in it too, or it would be chosen each time */
  const pick = async (language: string) => {
    if (args.isOwn) changeSettings({ spokenLanguage: language })
    await make(language)
  }

  return { state, make, pick, download }
}

// MARK: useVoiceText

interface MadeText {
  text: string
  language?: string
}

// What was made for yourself out of the messages of others, until the page closes
const made = new Map<string /* ZernoFile.id */, MadeText>()

/** `ownListUrl` is of the list with the message, when the message is yours */
export function useVoiceText(
  file: ZernoVoiceFile,
  ownListUrl: AutomergeUrl | undefined
) {
  const { service } = useAppContext()
  const [isAsked, setIsAsked] = useState(false)
  const [own, setOwn] = useState(() => made.get(file.id))
  const text = own?.text ?? file.voice.text?.val
  const language = own?.language ?? file.voice.language?.val

  const save = async (text: string, language?: string) => {
    if (!ownListUrl) {
      made.set(file.id, { text, language })
      setOwn({ text, language })
      return
    }
    try {
      await service.messages.setVoiceText({
        listUrl: ownListUrl,
        fileId: file.id,
        text,
        language,
      })
    } catch (e) {
      const description = (e as Error).message
      toast.error("Could not save the text", { description })
    }
  }

  const { state, make, pick, download } = useSpokenText({
    load: async () => new Blob((await service.files.load(file)) as BlobPart[]),
    onText: async (text, language) => {
      await save(text, language)
      setIsAsked(true)
    },
    isOwn: !!ownListUrl,
  })

  // Asked for but not there, as when the languages were not chosen
  const isOpen = isAsked && (text !== undefined || state !== undefined)

  const toggle = () => {
    if (isOpen) {
      setIsAsked(false)
      return
    }
    setIsAsked(true)
    if (text === undefined && (!state || state.status === "missing")) make()
  }

  return { text, language, isOpen, state, toggle, save, pick, download }
}

// MARK: useAddVoiceTexts

/** After they are sent: the text of your voice messages, if you want it */
export function useAddVoiceTexts() {
  const { service } = useAppContext()

  return async (listUrl: AutomergeUrl, files: ZernoUnsentFile[]) => {
    if (!canMakeText || !settings.voiceText) return
    const voices = files.filter(({ voice }) => voice && !voice.text)
    if (voices.length === 0) return
    try {
      const own = packs.own ?? (await readPacks())
      if (own.length === 0) return
      for (const { id, bytes } of voices) {
        const heard = await textOf(
          new Blob([bytes as BlobPart]),
          possibleLanguages(settings.spokenLanguage)
        )
        if ("missing" in heard || !heard.text) continue
        await service.messages.setVoiceText({
          listUrl,
          fileId: id,
          text: heard.text,
          language: heard.language,
        })
      }
    } catch (e) {
      // The voice message is there without it, and its button tells more
      console.error(e)
    }
  }
}
