import { useEffect, useEffectEvent } from "react"
import { ImmutableString } from "@automerge/automerge"
import { MicIcon, TextIcon } from "lucide-react"

import { IconAction } from "@/components/icon-action"
import { LanguageMenu } from "@/components/language-menu"
import { SpokenTextStatus } from "@/components/spoken-text-status"
import { Textarea } from "@/components/ui/textarea"
import { useSpokenText } from "@/hooks/voice-text"
import { canMakeText } from "@/lib/speech/speech"
import type { UnsentFile } from "@/lib/metadata"
import type { ZernoVoice } from "@/service"
import { formatDuration } from "@/utilities"

export interface UnsentVoiceProps {
  file: UnsentFile
  voice: ZernoVoice
  /** Its text is made at once */
  isChecked: boolean
  onChange: (file: UnsentFile) => void
}

/** A recording that waits, with its text if you want to see it first */
export function UnsentVoice({
  file,
  voice,
  isChecked,
  onChange,
}: UnsentVoiceProps) {
  const change = (changes: Partial<ZernoVoice>) =>
    onChange({ ...file, voice: { ...voice, ...changes } })
  const { state, make, pick, download } = useSpokenText({
    load: async () => new Blob([file.bytes as BlobPart]),
    onText: (text, language) =>
      change({
        text: new ImmutableString(text),
        language: new ImmutableString(language),
      }),
    isOwn: true,
  })
  const hasText = voice.text !== undefined

  const check = useEffectEvent(() => {
    if (!hasText) make()
  })
  useEffect(() => {
    if (isChecked) check()
  }, [isChecked])

  return (
    <div className="grid min-h-16 w-72 max-w-full content-center gap-1.5 rounded-lg bg-background/60 py-2 pr-7 pl-3 text-xs">
      <div className="flex items-center gap-2">
        <MicIcon className="size-5 shrink-0 text-muted-foreground" />
        <span className="grid min-w-0 flex-1">
          <span className="truncate font-medium">Voice message</span>
          <span className="text-muted-foreground">
            {formatDuration(voice.seconds)}
          </span>
        </span>
        {canMakeText && !hasText && !state && (
          <IconAction label="Show the text" onClick={() => make()}>
            <TextIcon />
          </IconAction>
        )}
      </div>
      {state && (
        <SpokenTextStatus state={state} onDownload={download} onPick={pick} />
      )}
      {hasText && (
        <Textarea
          aria-label="Text of the voice message"
          value={voice.text!.val}
          onChange={(e) =>
            change({ text: new ImmutableString(e.target.value) })
          }
          className="max-h-32 min-h-0 border-0 bg-foreground/5 px-2 py-1 dark:bg-foreground/5"
        />
      )}
      {hasText && !state && (
        <span>
          <LanguageMenu language={voice.language?.val} onPick={pick} />
        </span>
      )}
    </div>
  )
}
