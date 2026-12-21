import { ForwardIcon } from "lucide-react"
import { useDocSelector, useDocument, type AutomergeUrl } from "zerno-react"

import { useAppContext } from "@/app-context"
import { AccountAvatar } from "@/components/account-avatar"
import { EmojiText } from "@/components/emoji"
import { MessageLink } from "@/components/message-link"
import { useContact, useProfile } from "@/hooks/accounts"
import { channelLink } from "@/lib/channel-link"
import type { ZernoChannel, ZernoForwarded } from "@/service"
import { accountColor, formatTimestamp, shortId } from "@/utilities"

/** Who said it, above their words */
export function ForwardedAuthor({ forwarded }: { forwarded: ZernoForwarded }) {
  const name = useForwardedName(forwarded)
  return (
    <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium">
      <AccountAvatar id={forwarded.author} className="size-4" />
      <span
        className="truncate"
        style={{ color: accountColor(forwarded.author, true) }}
      >
        <EmojiText text={name} />
      </span>
    </p>
  )
}

/** Where and when they said it, below their words */
export function ForwardedSource({ forwarded }: { forwarded: ZernoForwarded }) {
  const { workspace } = useAppContext()
  const isMine = useDocSelector(workspace, (d) =>
    d.channels.includes(forwarded.channel)
  )
  const { date, time } = formatTimestamp(forwarded.createdAt)

  return (
    <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
      <ForwardIcon aria-hidden className="size-3 shrink-0" />
      <span className="truncate">
        Forwarded
        {isMine && (
          <SourceChannel
            channel={forwarded.channel}
            message={forwarded.message}
          />
        )}
      </span>
      {/* Outside the name, which is cut when it is long */}
      <span className="-ml-1">,</span>
      <span className="shrink-0">{date ? `${date}, ${time}` : time}</span>
    </p>
  )
}

interface SourceChannelProps {
  channel: AutomergeUrl
  message: string
}

function SourceChannel({ channel: url, message }: SourceChannelProps) {
  const [channel] = useDocument<ZernoChannel>(url, { suspense: false })
  if (!channel) return null
  return (
    <>
      {" from "}
      <span className="underline-offset-2 hover:underline">
        <MessageLink href={channelLink({ channel: url, message })}>
          #<EmojiText text={channel.name} />
        </MessageLink>
      </span>
    </>
  )
}

/** Your name for the author, or theirs, or the one that came along */
// eslint-disable-next-line react-refresh/only-export-components
export function useForwardedName({ author, name }: ZernoForwarded): string {
  const contact = useContact(author)
  const profile = useProfile(author)
  return contact?.name ?? profile?.name ?? name ?? shortId(author)
}
