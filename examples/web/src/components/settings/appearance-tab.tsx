import { useSyncExternalStore } from "react"
import { LinkIcon, PencilIcon, PlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { IconAction } from "@/components/icon-action"
import { Choice } from "@/components/settings/choice"
import { ResetAction } from "@/components/settings/reset-action"
import { Setting } from "@/components/settings/setting"
import { useTheme, type Theme } from "@/components/theme-provider"
import { openThemeEditor } from "@/hooks/navigation"
import {
  useChooseTheme,
  useMyThemes,
  useSharesTheme,
  useShareTheme,
} from "@/hooks/themes"
import { runChange } from "@/lib/run-change"
import { allColors, DARK_COLORS, LIGHT_COLORS, resetOf } from "@/lib/theme"
import type { ZernoTheme, ZernoThemeColors } from "@/service"
import { changeSettings, onSettingsChange, settings } from "@/settings"
import { cn } from "cn"

const SCALES = [80, 90, 100, 110, 120]
const SCALE = 100
// In them your messages look like all others
const LIGHT = { ...LIGHT_COLORS, ownMessages: allColors(LIGHT_COLORS).messages }
const DARK = { ...DARK_COLORS, ownMessages: allColors(DARK_COLORS).messages }
const READY = [
  { theme: "light", title: "Light", colors: [LIGHT] },
  { theme: "dark", title: "Dark", colors: [DARK] },
  { theme: "system", title: "System", colors: [LIGHT, DARK] },
] as const

export interface AppearanceTabProps {
  hasAccount?: boolean
}

export function AppearanceTab({ hasAccount = true }: AppearanceTabProps) {
  const { scale } = useSyncExternalStore(onSettingsChange, () => settings)
  const { setTheme } = useTheme()

  return (
    <div className="grid gap-1">
      <section aria-label="Theme" data-tour="theme" className="mb-2">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-3">
          {hasAccount ? <AccountThemes /> : <ReadyThemes onChoose={setTheme} />}
        </div>
      </section>

      {hasAccount && <ShareSetting />}

      <Setting title="Interface size" about="Text, buttons and spacing" wraps>
        <ResetAction
          title="Interface size"
          onReset={resetOf(scale, SCALE, SCALE, (scale) =>
            changeSettings({ scale })
          )}
        />
        <Choice
          label="Interface size"
          value={scale}
          options={SCALES}
          onChange={(scale) => changeSettings({ scale })}
          show={(scale) => `${scale}%`}
        />
      </Setting>
    </div>
  )
}

// MARK: ShareSetting

function ShareSetting() {
  const [sharesTheme, change] = useSharesTheme()
  return (
    <Setting
      title="Same theme on my devices"
      about={
        sharesTheme
          ? "Choosing one here changes it on the others"
          : "This device has a theme of its own"
      }
      htmlFor="settings-shares-theme"
    >
      <Switch
        id="settings-shares-theme"
        checked={sharesTheme}
        onCheckedChange={change}
      />
    </Setting>
  )
}

// MARK: Themes

function ReadyThemes({ onChoose }: { onChoose: (theme: Theme) => void }) {
  const { theme, ownTheme } = useTheme()
  return READY.map((ready) => (
    <ThemeCard
      key={ready.theme}
      title={ready.title}
      colors={ready.colors}
      isOn={!ownTheme && theme === ready.theme}
      onClick={() => onChoose(ready.theme)}
    />
  ))
}

function AccountThemes() {
  const themes = useMyThemes()
  const { ownTheme } = useTheme()
  const chooseTheme = useChooseTheme()
  const shareTheme = useShareTheme()

  const choose = (choice: string, own?: ZernoTheme) =>
    runChange("change the theme", () => chooseTheme(choice, own))

  const create = () => {
    const isDark = document.documentElement.classList.contains("dark")
    const { colors, look } = ownTheme ?? {
      colors: isDark ? DARK_COLORS : LIGHT_COLORS,
    }
    openThemeEditor({
      id: crypto.randomUUID(),
      theme: { name: "My theme", colors, look },
    })
  }

  return (
    <>
      <ReadyThemes onChoose={choose} />
      {Object.entries(themes).map(([id, theme]) => (
        <ThemeCard
          key={id}
          title={theme.name}
          colors={[theme.colors]}
          isOn={ownTheme?.id === id}
          onClick={() => choose(id, theme)}
        >
          <IconAction
            label={`Copy link to ${theme.name}`}
            onClick={() => shareTheme(theme)}
          >
            <LinkIcon />
          </IconAction>
          <IconAction
            label={`Edit ${theme.name}`}
            onClick={() => openThemeEditor({ id, theme })}
          >
            <PencilIcon />
          </IconAction>
        </ThemeCard>
      ))}
      <Button
        variant="outline"
        className="h-16 border-dashed text-muted-foreground"
        onClick={create}
      >
        <PlusIcon />
        New theme
      </Button>
    </>
  )
}

// MARK: ThemeCard

interface ThemeCardProps {
  title: string
  /** Two for one that changes */
  colors: readonly ZernoThemeColors[]
  isOn: boolean
  onClick: () => void
  children?: React.ReactNode
}

function ThemeCard({ title, colors, isOn, onClick, children }: ThemeCardProps) {
  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-label={title}
        aria-pressed={isOn}
        onClick={onClick}
        className={cn(
          "flex h-16 w-full cursor-pointer overflow-hidden rounded-lg border outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          isOn && "ring-2 ring-foreground"
        )}
      >
        {colors.map((colors) => (
          <ThemePicture key={colors.background} colors={colors} />
        ))}
      </button>
      <div className="flex h-7 items-center gap-1 text-xs">
        <span className={cn("min-w-0 flex-1 truncate", isOn && "font-medium")}>
          {title}
        </span>
        {children}
      </div>
    </div>
  )
}

/** The channel list, two messages and a button */
function ThemePicture({ colors }: { colors: ZernoThemeColors }) {
  const all = allColors(colors)
  return (
    <span className="flex flex-1" style={{ background: all.background }}>
      <span className="w-1/4" style={{ background: all.sidebar }} />
      <span className="flex flex-1 flex-col justify-center gap-1.5 px-2">
        <span
          className="h-2.5 w-3/4 rounded-full"
          style={{ background: all.messages }}
        />
        <span
          className="h-2.5 w-1/2 rounded-full"
          style={{ background: all.ownMessages }}
        />
        <span
          className="h-2.5 w-1/3 self-end rounded-full"
          style={{ background: all.buttons }}
        />
      </span>
    </span>
  )
}
