/* eslint-disable react-refresh/only-export-components */
import * as React from "react"

import { isDarkTheme, themeVariables } from "@/lib/theme"
import type { ZernoThemeColors } from "@/service"

type Theme = "dark" | "light" | "system"
type ResolvedTheme = "dark" | "light"

/** One of your own themes, kept here so that the next start has it at once */
export interface OwnTheme {
  id: string
  colors: ZernoThemeColors
}

type ThemeProviderProps = {
  children: React.ReactNode
  defaultTheme?: Theme
  storageKey?: string
  disableTransitionOnChange?: boolean
}

type ThemeProviderState = {
  theme: Theme
  /** Also leaves your own theme */
  setTheme: (theme: Theme) => void
  ownTheme: OwnTheme | undefined
  setOwnTheme: (ownTheme: OwnTheme) => void
  /** Over the chosen one, not kept */
  setPreview: (colors: ZernoThemeColors | undefined) => void
}

const COLOR_SCHEME_QUERY = "(prefers-color-scheme: dark)"
const THEME_VALUES: Theme[] = ["dark", "light", "system"]

const ThemeProviderContext = React.createContext<
  ThemeProviderState | undefined
>(undefined)

function isTheme(value: string | null): value is Theme {
  if (value === null) return false
  return THEME_VALUES.includes(value as Theme)
}

function getSystemTheme(): ResolvedTheme {
  if (window.matchMedia(COLOR_SCHEME_QUERY).matches) return "dark"
  return "light"
}

let variables: string[] = []

function setVariables(colors: ZernoThemeColors | undefined) {
  const { style } = document.documentElement
  for (const name of variables) style.removeProperty(name)
  variables = []
  if (!colors) return
  for (const [name, value] of Object.entries(themeVariables(colors))) {
    style.setProperty(name, value)
    variables.push(name)
  }
}

function disableTransitionsTemporarily() {
  const style = document.createElement("style")
  style.appendChild(
    document.createTextNode(
      "*,*::before,*::after{-webkit-transition:none!important;transition:none!important}"
    )
  )
  document.head.appendChild(style)

  return () => {
    window.getComputedStyle(document.body)
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        style.remove()
      })
    })
  }
}

export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = "theme",
  disableTransitionOnChange = true,
  ...props
}: ThemeProviderProps) {
  const [theme, setThemeState] = React.useState<Theme>(() => {
    const storedTheme = localStorage.getItem(storageKey)
    if (isTheme(storedTheme)) {
      return storedTheme
    }

    return defaultTheme
  })

  const ownKey = `${storageKey}-own`
  const [ownTheme, setOwnThemeState] = React.useState<OwnTheme | undefined>(
    () => {
      const stored = localStorage.getItem(ownKey)
      return stored ? JSON.parse(stored) : undefined
    }
  )
  const [preview, setPreview] = React.useState<ZernoThemeColors>()
  const colors = preview ?? ownTheme?.colors

  const setOwnTheme = React.useCallback(
    (next: OwnTheme) => {
      // What remains when the own one is deleted
      const nextTheme = isDarkTheme(next.colors) ? "dark" : "light"
      localStorage.setItem(storageKey, nextTheme)
      localStorage.setItem(ownKey, JSON.stringify(next))
      setThemeState(nextTheme)
      setOwnThemeState(next)
    },
    [storageKey, ownKey]
  )

  const setTheme = React.useCallback(
    (nextTheme: Theme) => {
      localStorage.removeItem(ownKey)
      setOwnThemeState(undefined)
      localStorage.setItem(storageKey, nextTheme)
      setThemeState(nextTheme)
    },
    [storageKey, ownKey]
  )

  const isApplied = React.useRef(false)
  const applyTheme = React.useCallback(
    (nextTheme: Theme, colors?: ZernoThemeColors) => {
      const root = document.documentElement
      const resolvedTheme =
        nextTheme === "system" ? getSystemTheme() : nextTheme
      const isFirst = !isApplied.current
      isApplied.current = true
      if (root.classList.contains(resolvedTheme)) {
        setVariables(colors)
        return
      }

      const swap = () => {
        const restoreTransitions = disableTransitionOnChange
          ? disableTransitionsTemporarily()
          : null

        root.classList.remove("light", "dark")
        root.classList.add(resolvedTheme)
        setVariables(colors)

        if (restoreTransitions) {
          restoreTransitions()
        }
      }

      if (isFirst || colors || !document.startViewTransition) {
        swap()
        return
      }

      document.startViewTransition(swap)
    },
    [disableTransitionOnChange]
  )

  React.useLayoutEffect(() => {
    if (colors) {
      applyTheme(isDarkTheme(colors) ? "dark" : "light", colors)
      return undefined
    }
    applyTheme(theme)

    if (theme !== "system") {
      return undefined
    }

    const mediaQuery = window.matchMedia(COLOR_SCHEME_QUERY)
    const handleChange = () => {
      applyTheme("system")
    }

    mediaQuery.addEventListener("change", handleChange)

    return () => {
      mediaQuery.removeEventListener("change", handleChange)
    }
  }, [theme, colors, applyTheme])

  React.useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.storageArea !== localStorage) {
        return
      }

      if (event.key !== storageKey) {
        return
      }

      if (isTheme(event.newValue)) {
        setThemeState(event.newValue)
        return
      }

      setThemeState(defaultTheme)
    }

    window.addEventListener("storage", handleStorageChange)

    return () => {
      window.removeEventListener("storage", handleStorageChange)
    }
  }, [defaultTheme, storageKey])

  const value = React.useMemo(
    () => ({
      theme,
      setTheme,
      ownTheme,
      setOwnTheme,
      setPreview,
    }),
    [theme, setTheme, ownTheme, setOwnTheme]
  )

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  )
}

export const useTheme = () => {
  const context = React.useContext(ThemeProviderContext)

  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider")
  }

  return context
}
