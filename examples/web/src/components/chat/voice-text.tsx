import { useState } from "react"
import { CheckIcon, PencilIcon, XIcon } from "lucide-react"

import { IconAction } from "@/components/icon-action"
import { LanguageMenu } from "@/components/language-menu"
import { SpokenTextStatus } from "@/components/spoken-text-status"
import { Textarea } from "@/components/ui/textarea"
import type { useVoiceText } from "@/hooks/voice-text"

export interface VoiceTextProps {
  voiceText: ReturnType<typeof useVoiceText>
  /** Your own can be corrected */
  isOwn: boolean
}

/** What is said in a voice message, below it */
export function VoiceText({ voiceText, isOwn }: VoiceTextProps) {
  const { text, language, state, save, pick, download } = voiceText
  const [draft, setDraft] = useState<string>()

  const saveDraft = () => {
    setDraft(undefined)
    if (draft!.trim()) save(draft!.trim())
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation()
      setDraft(undefined)
    } else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      saveDraft()
    }
  }

  // As the text of a message is edited, in its place
  if (draft !== undefined) {
    return (
      <div className="flex items-end gap-1 px-2.5 pb-2">
        <Textarea
          aria-label="Text of the voice message"
          value={draft}
          autoFocus
          onFocus={(e) =>
            e.currentTarget.setSelectionRange(draft.length, draft.length)
          }
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          className="min-h-0 min-w-0 flex-1 rounded-none border-0 p-0 focus-visible:ring-0 md:leading-5 dark:bg-transparent"
        />
        <IconAction label="Cancel" onClick={() => setDraft(undefined)}>
          <XIcon />
        </IconAction>
        <IconAction label="Save" onClick={saveDraft}>
          <CheckIcon />
        </IconAction>
      </div>
    )
  }
  return (
    <div className="grid gap-1 px-2.5 pb-2">
      {state && (
        <SpokenTextStatus state={state} onDownload={download} onPick={pick} />
      )}
      {text !== undefined && (
        <div className="flex flex-wrap items-center justify-end gap-1">
          <p className="w-full text-sm break-words whitespace-pre-wrap">
            {text}
          </p>
          {!state && (
            <span className="mr-auto">
              <LanguageMenu language={language} onPick={pick} />
            </span>
          )}
          {isOwn && (
            <IconAction label="Correct the text" onClick={() => setDraft(text)}>
              <PencilIcon />
            </IconAction>
          )}
        </div>
      )}
    </div>
  )
}
