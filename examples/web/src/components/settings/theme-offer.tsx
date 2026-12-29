import { useEffect, useState } from "react"

import { useAppContext } from "@/app-context"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import { useThemeLink } from "@/hooks/links"
import { useChooseTheme, useMyThemes } from "@/hooks/themes"
import { runChange } from "@/lib/run-change"
import { hardToRead } from "@/lib/theme"
import { themeLink } from "@/lib/theme-link"
import type { ZernoTheme } from "@/service"

/** The theme of an opened link, on the whole app until you decide */
export function ThemeOffer() {
  const [theme, forget] = useThemeLink()
  if (!theme) return null
  return <Offer theme={theme} onClose={forget} />
}

interface OfferProps {
  theme: ZernoTheme
  onClose: () => void
}

function Offer({ theme, onClose }: OfferProps) {
  const { service, workspace } = useAppContext()
  const { setPreview } = useTheme()
  const themes = useMyThemes()
  const chooseTheme = useChooseTheme()
  const [isSaving, setIsSaving] = useState(false)
  const unreadable = hardToRead(theme)

  useEffect(() => {
    setPreview(theme)
    return () => setPreview(undefined)
  }, [theme, setPreview])

  const add = async () => {
    setIsSaving(true)
    await runChange("add the theme", async () => {
      // The same link can be opened twice
      const link = themeLink(theme)
      let id = Object.keys(themes).find((id) => themeLink(themes[id]) === link)
      if (!id) {
        id = crypto.randomUUID()
        await service.themes.save({ workspace, id, theme })
      }
      await chooseTheme(id, theme)
      onClose()
    })
    setIsSaving(false)
  }

  return (
    <aside
      aria-label="Theme from a link"
      className="dark fixed inset-x-2 bottom-2 z-40 mx-auto flex max-w-md flex-wrap items-center gap-2 rounded-lg border bg-background p-3 plain-look text-sm text-foreground scheme-dark shadow-lg"
    >
      <div className="min-w-32 flex-1">
        <p className="truncate font-medium">{theme.name}</p>
        <p className="text-xs text-muted-foreground">
          {unreadable
            ? `Text is hard to read on ${unreadable}`
            : "This is how it looks"}
        </p>
      </div>
      <div className="ml-auto flex gap-2">
        <Button variant="outline" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button size="sm" disabled={isSaving} onClick={add}>
          Add theme
        </Button>
      </div>
    </aside>
  )
}
