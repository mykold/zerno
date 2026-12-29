import { useCallback, useEffect } from "react"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { showUndoToast } from "@/components/app-toast"
import { useTheme } from "@/components/theme-provider"
import { runChange } from "@/lib/run-change"
import type { ZernoTheme } from "@/service"

const NO_THEMES: Record<string /* Theme id */, ZernoTheme> = {}

// MARK: useMyThemes

export function useMyThemes(): Record<string /* Theme id */, ZernoTheme> {
  const { workspace } = useAppContext()
  return useDocSelector(workspace, (d) => d.themes) ?? NO_THEMES
}

// MARK: useFollowThemes

/** Another device can change or delete the theme that is on here */
export function useFollowThemes() {
  const themes = useMyThemes()
  const { theme, setTheme, ownTheme, setOwnTheme } = useTheme()

  useEffect(() => {
    if (!ownTheme) return
    const { id, colors } = ownTheme
    if (!themes[id]) {
      setTheme(theme)
      return
    }
    if (JSON.stringify(themes[id].colors) === JSON.stringify(colors)) return
    setOwnTheme({ id, colors: themes[id].colors })
  }, [themes, theme, setTheme, ownTheme, setOwnTheme])
}

// MARK: useDeleteTheme

export function useDeleteTheme() {
  const { service, workspace } = useAppContext()
  const { ownTheme, setOwnTheme } = useTheme()

  return useCallback(
    (id: string, theme: ZernoTheme) => {
      const wasOn = ownTheme?.id === id
      const undo = async () => {
        await service.themes.save({ workspace, id, theme })
        if (wasOn) setOwnTheme({ id, colors: theme.colors })
      }
      return runChange("delete the theme", async () => {
        await service.themes.delete({ workspace, id })
        showUndoToast({
          title: `Deleted ${theme.name}`,
          onUndo: () => runChange("bring the theme back", undo),
        })
      })
    },
    [service, workspace, ownTheme, setOwnTheme]
  )
}
