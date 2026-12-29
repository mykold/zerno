import type { DocHandle } from "zerno-core"

import type { ChannelService } from "./channels.js"
import type { FileService, ZernoFile, ZernoUnsentFile } from "./files.js"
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

/** What is behind the messages */
export type ZernoChatFill<File = ZernoFile> =
  | { kind: "gradient"; color: string; angle: number /* degrees */ }
  | { kind: "photo"; photo: File; fade: number /* percent */ }

/** What is missing is as in the ready themes */
export interface ZernoThemeLook<File = ZernoFile> {
  /** The name of a font on the device, or of one that comes with the app */
  font?: string
  /** Instead of `font` */
  fontFile?: File
  codeFont?: string
  fill?: ZernoChatFill<File>
  /** Messages without a bubble */
  isFlat?: boolean
  corners?: number /* pixels */
  spacing?: number /* percent, between the messages and in them */
  textSize?: number /* percent, of the messages */
}

export interface ZernoTheme<File = ZernoFile> {
  name: string
  colors: ZernoThemeColors
  look?: ZernoThemeLook<File>
}

/** With files that may not be stored yet */
export type ZernoThemeDraft = ZernoTheme<ZernoFile | ZernoUnsentFile>

/** The themes that you made, the same on all your devices */
export interface ZernoMyThemes {
  /** Missing until the first one. Their files are in the channel Saved */
  themes?: Record<string /* Theme id */, ZernoTheme>
  /** For the devices that do not have a choice of their own */
  chosenTheme?: string /* "light" | "dark" | "system" | Theme id */
}

export class ThemeService {
  private readonly files: FileService
  private readonly channels: ChannelService

  constructor(files: FileService, channels: ChannelService) {
    this.files = files
    this.channels = channels
  }

  /** Adds it, or replaces the one with this id */
  async save(args: {
    workspace: DocHandle<ZernoWorkspace>
    id: string
    theme: ZernoThemeDraft
  }): Promise<ZernoTheme> {
    const { workspace, id } = args
    const { look, ...about } = args.theme
    const theme: ZernoTheme = structuredClone(about)
    if (look) {
      const { fontFile, fill, ...rest } = look
      theme.look = { ...rest }
      if (fontFile) {
        theme.look.fontFile = await this.store(workspace, fontFile)
      }
      if (fill?.kind === "photo") {
        const photo = await this.store(workspace, fill.photo)
        theme.look.fill = { ...fill, photo }
      } else if (fill) {
        theme.look.fill = { ...fill }
      }
    }
    await workspace.change((d) => {
      d.themes ??= {}
      d.themes[id] = structuredClone(theme)
    })
    return theme
  }

  async delete(args: {
    workspace: DocHandle<ZernoWorkspace>
    id: string
  }): Promise<void> {
    const { workspace, id } = args
    await workspace.change((d) => delete d.themes?.[id])
  }

  /** For all devices that follow it */
  async choose(args: {
    workspace: DocHandle<ZernoWorkspace>
    choice: string /* "light" | "dark" | "system" | Theme id */
  }): Promise<void> {
    const { workspace, choice } = args
    if (workspace.fullDoc().chosenTheme === choice) return
    await workspace.change((d) => {
      d.chosenTheme = choice
    })
  }

  private async store(
    workspace: DocHandle<ZernoWorkspace>,
    file: ZernoFile | ZernoUnsentFile
  ): Promise<ZernoFile> {
    let stored = file
    if ("bytes" in stored) {
      stored = await this.files.save({
        channel: await this.channels.saved(workspace),
        author: workspace.fullDoc().account,
        file: stored,
        onProgress: () => {},
      })
    }
    // Without the preview, which only messages show
    const { id, list, name, type, size } = stored
    return { id, list, name, type, size }
  }
}
