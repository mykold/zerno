import { useEffect, useState } from "react"
import { XIcon } from "lucide-react"

import { useAppContext } from "@/app-context"
import { showUndoToast } from "@/components/app-toast"
import { IconAction } from "@/components/icon-action"
import { ColorRow } from "@/components/settings/color-row"
import { LookFields } from "@/components/settings/look-fields"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  closeThemeEditor,
  openThemeEditor,
  type ThemeEditing,
} from "@/hooks/navigation"
import {
  useChooseTheme,
  useDeleteTheme,
  useMyThemes,
  useThemeFiles,
} from "@/hooks/themes"
import { runChange } from "@/lib/run-change"
import {
  allColors,
  hardToRead,
  isDarkTheme,
  isSame,
  randomColors,
  resetOf,
  THEME_EDITOR_ID,
} from "@/lib/theme"
import type { ZernoThemeColors, ZernoThemeDraft } from "@/service"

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
  const { setPreview } = useTheme()
  const chooseTheme = useChooseTheme()
  const deleteTheme = useDeleteTheme()
  const isSaved = id in useMyThemes()
  const [draft, setDraft] = useState<ZernoThemeDraft>(editing.draft ?? theme)
  const [isSaving, setIsSaving] = useState(false)
  const { colors, look } = draft
  const isChanged = !isSame(draft, theme)
  const unreadable = hardToRead(draft)
  const fill = look?.fill
  useThemeFiles(look?.fontFile, fill?.kind === "photo" ? fill.photo : undefined)

  useEffect(() => {
    setPreview({ colors, look })
    return () => setPreview(undefined)
  }, [colors, look, setPreview])

  const setColors = (colors: ZernoThemeColors) => setDraft({ ...draft, colors })
  /** Without a color the part follows the main ones */
  const setPart = (part: Part, color?: string) => {
    const next = { ...colors }
    delete next[part]
    if (color) next[part] = color
    setColors(next)
  }
  const resetMain = (key: Main) => {
    const opened = theme.colors[key]
    return resetOf(colors[key], opened, opened, (color) =>
      setColors({ ...colors, [key]: color })
    )
  }
  const resetPart = (part: Part) =>
    resetOf(colors[part], theme.colors[part], undefined, (color) =>
      setPart(part, color)
    )

  const close = () => {
    closeThemeEditor()
    if (!isChanged) return
    showUndoToast({
      title: "The theme was not saved",
      onUndo: () => openThemeEditor({ id, theme, draft }),
    })
  }
  const save = async () => {
    setIsSaving(true)
    await runChange("save the theme", async () => {
      const name = draft.name.trim() || theme.name
      const saved = await service.themes.save({
        workspace,
        id,
        theme: { ...draft, name },
      })
      await chooseTheme(id, saved)
      closeThemeEditor()
    })
    setIsSaving(false)
  }
  const remove = () => {
    closeThemeEditor()
    deleteTheme(id, theme)
  }

  return (
    <aside
      id={THEME_EDITOR_ID}
      tabIndex={-1}
      aria-label="Theme"
      className="dark fixed inset-x-0 bottom-0 z-40 flex h-1/2 flex-col border-t bg-background plain-look text-sm text-foreground scheme-dark outline-none md:top-0 md:left-auto md:h-auto md:w-80 md:border-t-0 md:border-l"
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
            onReset={resetMain(key)}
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
            onChange={(color) => setPart(key, color)}
            onReset={resetPart(key)}
          />
        ))}

        <LookFields
          look={look ?? {}}
          opened={theme.look ?? {}}
          colors={colors}
          onChange={(look) => setDraft({ ...draft, look })}
        />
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
        <Button
          size="sm"
          className="ml-auto"
          disabled={isSaving}
          onClick={save}
        >
          {isSaving ? "Saving" : "Save"}
        </Button>
      </footer>
    </aside>
  )
}
