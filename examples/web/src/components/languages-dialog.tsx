import { useState } from "react"

import { ProgressLine } from "@/components/progress-line"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import {
  closeLanguages,
  downloadSize,
  getPack,
  useLanguagePacks,
  useLanguagesDialog,
} from "@/hooks/voice-text"
import {
  likelyPacks,
  packName,
  PACKS,
  type LanguagePack,
} from "@/lib/speech/packs"
import { formatSize } from "@/utilities"

/** Asks before anything is downloaded, and says how much it is */
export function LanguagesDialog() {
  const { isOpen, onReady } = useLanguagesDialog()
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && closeLanguages()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Text from voice messages</DialogTitle>
          <DialogDescription>
            It is made on this device. Choose the languages you hear, you can
            remove them in the settings.
          </DialogDescription>
        </DialogHeader>
        <LanguagesForm onReady={onReady} />
      </DialogContent>
    </Dialog>
  )
}

function LanguagesForm({ onReady }: { onReady?: () => void }) {
  const { own = [], downloading } = useLanguagePacks()
  const [chosen, setChosen] = useState<LanguagePack[]>(() =>
    own.length > 0 ? [] : likelyPacks()
  )
  const missing = chosen.filter((pack) => !own.includes(pack))
  const isBusy = downloading.size > 0

  const download = async () => {
    for (const pack of missing) {
      if (!(await getPack(pack))) return
    }
    closeLanguages()
    onReady?.()
  }

  return (
    <>
      <ul className="grid gap-3">
        {PACKS.map((pack) => {
          const isOwn = own.includes(pack)
          const part = downloading.get(pack.id)
          const status = isOwn ? "On this device" : formatSize(pack.size)

          return (
            <li key={pack.id} className="flex items-center gap-2.5">
              <Checkbox
                id={`languages-${pack.id}`}
                checked={isOwn || chosen.includes(pack)}
                disabled={isOwn || isBusy}
                onCheckedChange={(isChecked) =>
                  setChosen(
                    isChecked
                      ? [...chosen, pack]
                      : chosen.filter((other) => other !== pack)
                  )
                }
              />
              <Label
                htmlFor={`languages-${pack.id}`}
                className="min-w-0 flex-1 font-normal"
              >
                {packName(pack)}
              </Label>
              {part === undefined ? (
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {status}
                </span>
              ) : (
                <ProgressLine
                  label={`Downloading ${packName(pack)}`}
                  part={part}
                  className="w-20 shrink-0"
                />
              )}
            </li>
          )
        })}
      </ul>
      <DialogFooter>
        <Button disabled={missing.length === 0 || isBusy} onClick={download}>
          {isBusy
            ? "Downloading"
            : `Download ${formatSize(downloadSize(missing))}`}
        </Button>
      </DialogFooter>
    </>
  )
}
