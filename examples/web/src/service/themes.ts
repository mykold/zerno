import type { DocHandle } from "zerno-core"

import type { ZernoWorkspace } from "./workspaces.js"

/** As `#rrggbb`. What is missing follows from the first three */
export interface ZernoThemeColors {
  background: string
  text: string
  buttons: string
  sidebar?: string
  ownMessages?: string
  messages?: string
  lines?: string
  mentions?: string
  unread?: string
}

export interface ZernoTheme {
  name: string
  colors: ZernoThemeColors
}

/** The themes that you made, the same on all your devices */
export interface ZernoMyThemes {
  /** Missing until the first one */
  themes?: Record<string /* Theme id */, ZernoTheme>
}

export class ThemeService {
  /** Adds it, or replaces the one with this id */
  async save(args: {
    workspace: DocHandle<ZernoWorkspace>
    id: string
    theme: ZernoTheme
  }): Promise<void> {
    const { workspace, id, theme } = args
    await workspace.change((d) => {
      d.themes ??= {}
      d.themes[id] = structuredClone(theme)
    })
  }

  async delete(args: {
    workspace: DocHandle<ZernoWorkspace>
    id: string
  }): Promise<void> {
    const { workspace, id } = args
    await workspace.change((d) => delete d.themes?.[id])
  }
}
