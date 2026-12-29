import type { MouseEvent, ReactNode } from "react"
import { useDocSelector, useDocument } from "zerno-react"

import { useAppContext } from "@/app-context"
import { EmojiText } from "@/components/emoji"
import { useOpenPath } from "@/hooks/links"
import {
  noteOf,
  parseChannelLink,
  pathInApp,
  type ChannelLink,
} from "@/lib/channel-link"
import { openedTheme } from "@/lib/theme-link"
import type { ZernoChannel, ZernoTheme } from "@/service"

export interface MessageLinkProps {
  href: string
  children: ReactNode
  className?: string
}

/** Links to this app open in place, since it runs in one tab */
export function MessageLink({ href, children, className }: MessageLinkProps) {
  const openPath = useOpenPath()
  const path = pathInApp(href)

  const onClick = (e: MouseEvent) => {
    if (!path || e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault()
    openPath(path)
  }

  const link = parseChannelLink(href)
  // Text that the author wrote for the link stays
  const isBare = children === href
  const theme = isBare ? themeOf(path) : undefined

  let label = children
  if (theme) label = <ThemeLabel theme={theme} />
  else if (link && isBare) {
    label = <LinkLabel link={link}>{children}</LinkLabel>
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onClick}
      className={className}
    >
      {label}
    </a>
  )
}

/** Its address is long and says nothing, `undefined` for any other link */
function themeOf(path: string | undefined): ZernoTheme | undefined {
  if (!path?.startsWith("/#")) return undefined
  try {
    return openedTheme(path.slice(1))
  } catch {
    return undefined
  }
}

function ThemeLabel({ theme }: { theme: ZernoTheme }) {
  const { background, text, buttons } = theme.colors
  return (
    <>
      Theme {theme.name}
      {[background, text, buttons].map((color, i) => (
        <span
          key={i}
          className="ml-1 inline-block size-3 rounded-full border align-middle"
          style={{ background: color }}
        />
      ))}
    </>
  )
}

interface LinkLabelProps {
  link: ChannelLink
  children: ReactNode
}

function LinkLabel({ link, children }: LinkLabelProps) {
  const { workspace } = useAppContext()
  const isMine = useDocSelector(workspace, (d) =>
    d.channelUrls.includes(link.channelUrl)
  )
  if (!isMine) return children
  return <ChannelLabel link={link}>{children}</ChannelLabel>
}

function ChannelLabel({ link, children }: LinkLabelProps) {
  const [channel] = useDocument<ZernoChannel>(link.channelUrl, {
    suspense: false,
  })
  if (!channel) return children
  return (
    <>
      {link.messageId && "Message in "}
      {noteOf(link) && "Note in "}#<EmojiText text={channel.name} />
    </>
  )
}
