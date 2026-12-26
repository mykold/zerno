import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { keyNames, SHORTCUTS, type ShortcutName } from "@/lib/shortcuts"

/** The keys of a shortcut, not shown where there is no keyboard */
export function ShortcutKeys({ name }: { name: ShortcutName }) {
  return (
    <KbdGroup className="pointer-coarse:hidden">
      {keyNames(SHORTCUTS[name]).map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </KbdGroup>
  )
}
