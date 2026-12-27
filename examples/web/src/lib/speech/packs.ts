// The model is tinyasr (GPL-3.0), `fetch-models.sh` puts its files on the server

/** A new model goes into a folder of its own, and what is in the old one is deleted */
export const MODEL_VERSION = "tinyasr-1"
export const MODEL_SOURCE = "https://github.com/dkaraush/tinyasr"

export interface LanguagePack {
  id: string
  /** The codes of the model */
  languages: string[]
  size: number /* bytes */
}

export const PACKS: LanguagePack[] = [
  { id: "en-ru-uk", languages: ["uk", "en", "ru"], size: 33_400_935 },
  { id: "pl-cs-sk", languages: ["pl", "cs", "sk"], size: 31_813_790 },
  { id: "fr-de", languages: ["fr", "de"], size: 32_274_593 },
  // It knows English too, but the first one knows it better
  { id: "en-es-it-pt", languages: ["es", "it", "pt"], size: 32_201_841 },
]

/** What comes with the first pack: it hears where the speech is, and in what language */
export const SHARED_FILES = ["vad", "language"] as const
export const SHARED_SIZE = 1_936_861 + 3_878_012 + 881_201

const names = new Intl.DisplayNames(["en"], { type: "language" })

export function languageName(code: string): string {
  return names.of(code) ?? code
}

export function packName({ languages }: LanguagePack): string {
  return languages.map(languageName).join(", ")
}

export function packOf(language: string): LanguagePack | undefined {
  return PACKS.find(({ languages }) => languages.includes(language))
}

/** What the browser says that you read, to begin with */
export function likelyPacks(): LanguagePack[] {
  const codes = navigator.languages.map((tag) => tag.split("-")[0])
  const likely = PACKS.filter(({ languages }) =>
    languages.some((code) => codes.includes(code))
  )
  return likely.length > 0 ? likely : [PACKS[0]]
}
