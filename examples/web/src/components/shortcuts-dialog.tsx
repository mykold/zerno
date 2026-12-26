import { ShortcutKeys } from "@/components/shortcut-keys"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { useShortcut } from "@/hooks/browser"
import { useChannelShortcuts } from "@/hooks/channels"
import {
  openSearch,
  showShortcuts,
  useShortcutsDialog,
} from "@/hooks/navigation"
import { SHORTCUTS, type ShortcutName } from "@/lib/shortcuts"

const NAMES = Object.keys(SHORTCUTS) as ShortcutName[]

/** Listens to the keys that work everywhere and shows the list of all */
export function ShortcutsDialog() {
  const isOpen = useShortcutsDialog()
  useShortcut("search", openSearch)
  useShortcut("help", () => showShortcuts(true))
  useChannelShortcuts()

  return (
    <Dialog open={isOpen} onOpenChange={showShortcuts}>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <dl className="grid gap-2">
          {NAMES.map((name) => (
            <div key={name} className="flex items-center justify-between gap-4">
              <dt>{SHORTCUTS[name].label}</dt>
              <dd>
                <ShortcutKeys name={name} />
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  )
}
