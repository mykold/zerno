import { DownloadIcon } from "lucide-react"

import { IconAction } from "@/components/icon-action"
import { LanguageMenu } from "@/components/language-menu"
import { ProgressLine } from "@/components/progress-line"
import { Quoted } from "@/components/quoted"
import { useLanguagePacks, type SpokenTextState } from "@/hooks/voice-text"
import { languageName, packOf } from "@/lib/speech/packs"
import { formatSize } from "@/utilities"

export interface SpokenTextStatusProps {
  state: SpokenTextState
  onDownload: (language: string) => void
  /** Makes it again in this language */
  onPick: (language: string) => void
}

/** What stands in place of the text while there is none */
export function SpokenTextStatus({
  state,
  onDownload,
  onPick,
}: SpokenTextStatusProps) {
  const { downloading } = useLanguagePacks()

  if (state.status === "making") return <Line>Making the text</Line>
  if (state.status === "silent") {
    return (
      <div className="flex items-center justify-between gap-1">
        <Line>No words in it</Line>
        <LanguageMenu onPick={onPick} />
      </div>
    )
  }

  const name = languageName(state.language)
  const pack = packOf(state.language)!
  const part = downloading.get(pack.id)
  if (part !== undefined) {
    return (
      <div className="grid gap-1.5">
        <Line>
          Downloading <Quoted>{name}</Quoted>
        </Line>
        <ProgressLine label={`Downloading ${name}`} part={part} />
      </div>
    )
  }
  return (
    <div className="flex items-center gap-1">
      <Line>
        Sounds like <Quoted>{name}</Quoted>
      </Line>
      <IconAction
        label={`Download ${name}, ${formatSize(pack.size)}`}
        onClick={() => onDownload(state.language)}
      >
        <DownloadIcon />
      </IconAction>
      <span className="ml-auto">
        <LanguageMenu onPick={onPick} />
      </span>
    </div>
  )
}

function Line({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="text-xs text-muted-foreground">
      {children}
    </p>
  )
}
