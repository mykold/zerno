import { useSyncExternalStore } from "react"
import { PlusIcon, Trash2Icon } from "lucide-react"

import { IconAction } from "@/components/icon-action"
import { Setting } from "@/components/settings/setting"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { forgetPack, showLanguages, useLanguagePacks } from "@/hooks/voice-text"
import { MODEL_SOURCE, packName, SHARED_SIZE } from "@/lib/speech/packs"
import { changeSettings, onSettingsChange, settings } from "@/settings"
import { formatSize } from "@/utilities"

export function VoiceTextSettings() {
  const { voiceText } = useSyncExternalStore(onSettingsChange, () => settings)
  const { own = [] } = useLanguagePacks()

  if (own.length === 0) {
    return (
      <Setting
        title="Text from voice messages"
        about="Made on this device, once it has the languages"
      >
        <Button variant="outline" size="sm" onClick={() => showLanguages()}>
          Languages
        </Button>
      </Setting>
    )
  }

  let size = SHARED_SIZE
  for (const pack of own) size += pack.size
  return (
    <section aria-label="Text from voice messages" className="border-b pb-2">
      <Setting
        title="Text from what I record"
        about="Added after sending, people open it if they want"
        htmlFor="settings-voice-text"
      >
        <Switch
          id="settings-voice-text"
          checked={voiceText}
          onCheckedChange={(voiceText) => changeSettings({ voiceText })}
        />
      </Setting>
      <Setting
        title="Languages of voice messages"
        about={
          <>
            {formatSize(size)} on this device, made with{" "}
            <a href={MODEL_SOURCE} target="_blank" rel="noreferrer">
              tinyasr
            </a>{" "}
            (GPL-3.0)
          </>
        }
      >
        <IconAction label="Add languages" onClick={() => showLanguages()}>
          <PlusIcon />
        </IconAction>
      </Setting>
      <ul>
        {own.map((pack) => (
          <li key={pack.id} className="flex items-center gap-2 py-1 text-sm">
            <span className="min-w-0 flex-1">{packName(pack)}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {formatSize(pack.size)}
            </span>
            <IconAction
              label={`Remove, frees ${formatSize(pack.size)}`}
              onClick={() => forgetPack(pack)}
            >
              <Trash2Icon />
            </IconAction>
          </li>
        ))}
      </ul>
    </section>
  )
}
