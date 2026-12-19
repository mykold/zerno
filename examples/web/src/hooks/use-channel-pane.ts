import { useSyncExternalStore } from "react"
import { useSearchParams } from "react-router"

import { changeSettings, onSettingsChange, settings } from "@/settings"

const VIEWS = [
  "channel",
  "rename",
  "add",
  "invites",
  "new-invite",
  "add-by-code",
  "add-from-contacts",
] as const
const VIEWS_OF_ONE = ["member", "invite"] as const

/** What the pane of a channel shows */
export type ChannelPaneView =
  | { name: (typeof VIEWS)[number] }
  | { name: (typeof VIEWS_OF_ONE)[number]; id: string }

function parseView(param: string): ChannelPaneView {
  const [name, id] = param.split(":")
  const ofOne = VIEWS_OF_ONE.find((view) => view === name)
  if (ofOne && id) return { name: ofOne, id }
  return { name: VIEWS.find((view) => view === name) ?? "channel" }
}

/**
 * Kept in the URL, so going back and reloading work. With room next to the
 * chat the pane also stays open from channel to channel until it is closed.
 */
export function useChannelPane() {
  const [params, setParams] = useSearchParams()
  const staysOpen = useSyncExternalStore(
    onSettingsChange,
    () => settings.isChannelPaneOpen
  )
  const param = params.get("channel")

  let view: ChannelPaneView | undefined
  if (param) view = parseView(param)

  const open = (view: ChannelPaneView) => {
    changeSettings({ isChannelPaneOpen: true })
    setParams((params) => {
      params.delete("notes")
      params.set(
        "channel",
        "id" in view ? `${view.name}:${view.id}` : view.name
      )
      return params
    })
  }
  const close = () => {
    changeSettings({ isChannelPaneOpen: false })
    if (!param) return
    setParams((params) => {
      params.delete("channel")
      return params
    })
  }
  return { view, staysOpen, open, close }
}
