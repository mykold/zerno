import { useEffect, useId, useState } from "react"
import { RotateCcwIcon, XIcon } from "lucide-react"

import { useAppContext } from "@/app-context"
import { showUndoToast } from "@/components/app-toast"
import { IconAction } from "@/components/icon-action"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  closeThemeEditor,
  openThemeEditor,
  type ThemeEditing,
} from "@/hooks/navigation"
import { useDeleteTheme, useMyThemes } from "@/hooks/themes"
import { runChange } from "@/lib/run-change"
import {
  allColors,
  hardToRead,
  isDarkTheme,
  randomColors,
  THEME_EDITOR_ID,
} from "@/lib/theme"
import type { ZernoThemeColors } from "@/service"

const MAX_NAME_LENGTH = 40

const MAIN = {
  background: "Background",
  text: "Text",
  buttons: "Buttons",
} as const
const PARTS = {
  sidebar: "Channel list",
  ownMessages: "My messages",
  messages: "Messages of others",
  lines: "Lines",
  mentions: "Mentions and reactions",
  unread: "Unread",
} as const

type Main = keyof typeof MAIN
type Part = keyof typeof PARTS

/**
 * Next to the app, which shows every change at once. Its own colors never
 * change, so that a theme nobody can read can still be undone
 */
export function ThemeEditor({ editing }: { editing: ThemeEditing }) {
  const { id, theme } = editing
  const { service, workspace } = useAppContext()
  const { setPreview, setOwnTheme } = useTheme()
  const deleteTheme = useDeleteTheme()
  const isSaved = id in useMyThemes()
  const [draft, setDraft] = useState(editing.draft ?? theme)
  const { colors } = draft
  const isChanged = JSON.stringify(draft) !== JSON.stringify(theme)
  const unreadable = hardToRead(colors)

  useEffect(() => {
    setPreview(colors)
    return () => setPreview(undefined)
  }, [colors, setPreview])

  const setColors = (colors: ZernoThemeColors) => setDraft({ ...draft, colors })
  const follow = (part: Part) => {
    const next = { ...colors }
    delete next[part]
    setColors(next)
  }

  const close = () => {
    closeThemeEditor()
    if (!isChanged) return
    showUndoToast({
      title: "The theme was not saved",
      onUndo: () => openThemeEditor({ id, theme, draft }),
    })
  }
  const save = () =>
    runChange("save the theme", async () => {
      const name = draft.name.trim() || theme.name
      await service.themes.save({ workspace, id, theme: { name, colors } })
      setOwnTheme({ id, colors })
      closeThemeEditor()
    })
  const remove = () => {
    closeThemeEditor()
    deleteTheme(id, theme)
  }

  return (
    <aside
      id={THEME_EDITOR_ID}
      tabIndex={-1}
      aria-label="Theme"
      className="dark fixed inset-x-0 bottom-0 z-40 flex h-1/2 flex-col border-t bg-background text-sm text-foreground scheme-dark outline-none md:top-0 md:left-auto md:h-auto md:w-80 md:border-t-0 md:border-l"
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
        <Input
          aria-label="Name of the theme"
          value={draft.name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
        <IconAction label="Close" onClick={close}>
          <XIcon />
        </IconAction>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {(Object.keys(MAIN) as Main[]).map((key) => (
          <ColorRow
            key={key}
            title={MAIN[key]}
            color={colors[key]}
            onChange={(color) => setColors({ ...colors, [key]: color })}
          />
        ))}
        <p aria-live="polite" className="min-h-5 text-xs text-amber-400">
          {unreadable && `Text is hard to read on ${unreadable}`}
        </p>

        <h3 className="mt-3 font-medium">Each part on its own</h3>
        <p className="mb-1 text-xs text-muted-foreground">
          They follow the colors above until you change them
        </p>
        {(Object.keys(PARTS) as Part[]).map((key) => (
          <ColorRow
            key={key}
            title={PARTS[key]}
            color={allColors(colors)[key]}
            onChange={(color) => setColors({ ...colors, [key]: color })}
            onReset={colors[key] ? () => follow(key) : undefined}
          />
        ))}
      </div>

      <footer className="flex shrink-0 flex-wrap gap-2 border-t p-3">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setColors(randomColors(isDarkTheme(colors)))}
        >
          Random
        </Button>
        {isChanged && (
          <Button variant="outline" size="sm" onClick={() => setDraft(theme)}>
            Undo
          </Button>
        )}
        {isSaved && !isChanged && (
          <Button variant="destructive" size="sm" onClick={remove}>
            Delete
          </Button>
        )}
        <Button size="sm" className="ml-auto" onClick={save}>
          Save
        </Button>
      </footer>
    </aside>
  )
}

// MARK: ColorRow

interface ColorRowProps {
  title: string
  color: string
  onChange: (color: string) => void
  /** Only when it does not follow the others */
  onReset?: () => void
}

function ColorRow({ title, color, onChange, onReset }: ColorRowProps) {
  const id = useId()
  return (
    <div className="flex h-10 items-center gap-2">
      <Label htmlFor={id} className="flex-1 font-normal">
        {title}
      </Label>
      {onReset && (
        <IconAction label={`Reset ${title.toLowerCase()}`} onClick={onReset}>
          <RotateCcwIcon />
        </IconAction>
      )}
      <input
        id={id}
        type="color"
        value={color}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-11 cursor-pointer rounded-md border border-input bg-transparent p-0.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
    </div>
  )
}
