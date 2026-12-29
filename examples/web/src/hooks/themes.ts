import { useCallback, useEffect, useSyncExternalStore } from "react"
import { toast } from "sonner"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { showUndoToast } from "@/components/app-toast"
import { isTheme, useTheme, type Theme } from "@/components/theme-provider"
import { fileUrl } from "@/lib/file-url"
import { runChange } from "@/lib/run-change"
import { addFont } from "@/lib/theme"
import { leftOutOfLink, themeLink } from "@/lib/theme-link"
import type { ZernoFile, ZernoTheme, ZernoUnsentFile } from "@/service"
import { changeSettings, onSettingsChange, settings } from "@/settings"

const NO_THEMES: Record<string /* Theme id */, ZernoTheme> = {}

// MARK: useMyThemes

export function useMyThemes(): Record<string /* Theme id */, ZernoTheme> {
  const { workspace } = useAppContext()
  return useDocSelector(workspace, (d) => d.themes) ?? NO_THEMES
}

// MARK: useChooseTheme

/** Here, and on the devices that share the theme if this is one of them */
export function useChooseTheme() {
  const { service, workspace } = useAppContext()
  const { setTheme, setOwnTheme } = useTheme()

  return useCallback(
    async (choice: string, own?: ZernoTheme) => {
      // First, or `useFollowThemes` would bring the one before back
      if (settings.sharesTheme) {
        await service.themes.choose({ workspace, choice })
      }
      if (own) setOwnTheme({ id: choice, colors: own.colors, look: own.look })
      else setTheme(choice as Theme)
    },
    [service, workspace, setTheme, setOwnTheme]
  )
}

// MARK: useSharesTheme

export function useSharesTheme() {
  const { service, workspace } = useAppContext()
  const { theme, ownTheme } = useTheme()
  const sharesTheme = useSyncExternalStore(
    onSettingsChange,
    () => settings.sharesTheme
  )

  const change = (sharesTheme: boolean) =>
    runChange("share the theme", async () => {
      // The one that the others have wins, `useFollowThemes` turns it on
      const { chosenTheme, themes } = workspace.fullDoc()
      const isThere = isTheme(chosenTheme) || themes?.[chosenTheme ?? ""]
      if (sharesTheme && !isThere) {
        const choice = ownTheme?.id ?? theme
        await service.themes.choose({ workspace, choice })
      }
      changeSettings({ sharesTheme })
    })
  return [sharesTheme, change] as const
}

// MARK: useShareTheme

/** Copies a link with all of the theme in it */
export function useShareTheme() {
  return useCallback(async (theme: ZernoTheme) => {
    try {
      await navigator.clipboard.writeText(themeLink(theme))
    } catch (e) {
      const description = (e as Error).message
      toast.error("Could not copy the link", { description })
      return
    }
    const leftOut = leftOutOfLink(theme)
    toast.success("Link to the theme copied", {
      description: leftOut && `Without your ${leftOut}`,
    })
  }, [])
}

// MARK: useFollowThemes

/**
 * Another device can choose the theme for all of them, and change or delete
 * the one that is on here
 */
export function useFollowThemes() {
  const themes = useMyThemes()
  const { workspace } = useAppContext()
  const { theme, setTheme, ownTheme, setOwnTheme } = useTheme()
  const chosenTheme = useDocSelector(workspace, (d) => d.chosenTheme)
  const sharesTheme = useSyncExternalStore(
    onSettingsChange,
    () => settings.sharesTheme
  )
  const shared = sharesTheme ? chosenTheme : undefined

  useEffect(() => {
    if (isTheme(shared)) {
      if (ownTheme || theme !== shared) setTheme(shared)
      return
    }
    let id = ownTheme?.id
    // Not there once it is deleted
    if (shared && themes[shared]) id = shared
    if (!id) return
    const saved = themes[id]
    if (!saved) {
      setTheme(theme)
      return
    }
    const isSame =
      id === ownTheme?.id &&
      JSON.stringify([saved.colors, saved.look]) ===
        JSON.stringify([ownTheme.colors, ownTheme.look])
    if (isSame) return
    setOwnTheme({ id, colors: saved.colors, look: saved.look })
  }, [shared, themes, theme, setTheme, ownTheme, setOwnTheme])
}

// MARK: useThemeFiles

type ThemeFile = ZernoFile | ZernoUnsentFile

/** Makes the font and the photo of a theme ready to be shown */
export function useThemeFiles(
  fontFile: ThemeFile | undefined,
  photo: ThemeFile | undefined
) {
  const { files } = useAppContext().service
  const { addPhotoUrl } = useTheme()

  const chunksOf = useCallback(
    async (file: ThemeFile) => {
      if ("bytes" in file) return [file.bytes]
      return await files.load(file)
    },
    [files]
  )

  useEffect(() => {
    if (!fontFile) return
    runChange("load the font", async () => {
      await addFont(fontFile.id, await chunksOf(fontFile))
    })
  }, [fontFile, chunksOf])

  useEffect(() => {
    if (!photo) return
    runChange("load the photo", async () => {
      const chunks = await chunksOf(photo)
      addPhotoUrl(photo.id, fileUrl(photo.id, chunks, photo.type))
    })
  }, [photo, chunksOf, addPhotoUrl])
}

/** Of the theme that is on */
export function useOwnThemeFiles() {
  const look = useTheme().ownTheme?.look
  const fill = look?.fill
  useThemeFiles(look?.fontFile, fill?.kind === "photo" ? fill.photo : undefined)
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
        if (wasOn) setOwnTheme({ id, colors: theme.colors, look: theme.look })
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
