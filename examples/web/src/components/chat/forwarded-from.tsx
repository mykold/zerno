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
    d.channelUrls.includes(forwarded.channel)
  )
  const { date, time } = formatTimestamp(forwarded.createdAt)

  return (
    <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
      <ForwardIcon aria-hidden className="size-3 shrink-0" />
      <span className="truncate">
        Forwarded
        {isMine && (
          <SourceChannel
            channelUrl={forwarded.channel}
            messageId={forwarded.message}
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
  channelUrl: AutomergeUrl
  messageId: string
}

function SourceChannel({ channelUrl, messageId }: SourceChannelProps) {
  const [channel] = useDocument<ZernoChannel>(channelUrl, { suspense: false })
  if (!channel) return null
  return (
    <>
      {" from "}
      <span className="underline-offset-2 hover:underline">
        <MessageLink href={channelLink({ channelUrl, messageId })}>
          #<EmojiText text={channel.name} />
        </MessageLink>
      </span>
    </>
  )
}

/** Next to who forwarded it */
export function ForwardedName({ forwarded }: { forwarded: ZernoForwarded }) {
  const name = useForwardedName(forwarded)
  return (
    <span className="truncate text-muted-foreground">
      <ForwardIcon
        aria-label="Forwarded from"
        className="mr-1 inline size-3 align-[-0.15em]"
      />
      <EmojiText text={name} />
    </span>
  )
}

/** Your name for the author, or theirs, or the one that came along */
function useForwardedName({ author, name }: ZernoForwarded): string {
  const contact = useContact(author)
  const profile = useProfile(author)
  return contact?.name ?? profile?.name ?? name ?? shortId(author)
}
