import { AccountAvatar } from "@/components/account-avatar"
import { AccountName } from "@/components/account-name"
import { ForwardedName } from "@/components/chat/forwarded-from"
import { EmojiText } from "@/components/emoji"
import { useNames } from "@/hooks/accounts"
import { labelMentions } from "@/lib/mentions"
import { searchedText, type ZernoMessage } from "@/service"
import { formatTimestamp } from "@/utilities"

export interface MessageResultProps {
  message: ZernoMessage
  /** In lower case */
  query: string
  /** Where it was written, when that is not clear */
  channelName?: string
}

/** A message that a search found */
export function MessageResult({
  message,
  query,
  channelName,
}: MessageResultProps) {
  const nameOf = useNames()
  const { date, time } = formatTimestamp(message.createdAt)

  return (
    <>
      <AccountAvatar id={message.author} className="size-6 self-start" />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex items-baseline gap-2 text-xs">
          <span className="truncate font-medium">
            <AccountName id={message.author} />
          </span>
          {message.forwarded && <ForwardedName forwarded={message.forwarded} />}
          {channelName !== undefined && (
            <span className="min-w-0 truncate text-muted-foreground">
              #<EmojiText text={channelName} />
            </span>
          )}
          <span className="ml-auto shrink-0 text-muted-foreground">
            {date ? `${date}, ${time}` : time}
          </span>
        </span>
        <span className="line-clamp-2 break-words">
          <Highlight
            text={excerpt(labelMentions(searchedText(message), nameOf), query)}
            query={query}
          />
        </span>
      </span>
    </>
  )
}

const BEFORE_MATCH = 40

/** Starts near the match, or two lines may not reach it */
function excerpt(text: string, query: string): string {
  const start = text.toLowerCase().indexOf(query) - BEFORE_MATCH
  return start > BEFORE_MATCH ? `…${text.slice(start)}` : text
}

export function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return <EmojiText text={text} />
  const start = text.toLowerCase().indexOf(query)
  if (start < 0) return <EmojiText text={text} />
  const end = start + query.length
  return (
    <>
      <EmojiText text={text.slice(0, start)} />
      <mark className="rounded-sm bg-highlight/40 text-inherit">
        <EmojiText text={text.slice(start, end)} />
      </mark>
      <EmojiText text={text.slice(end)} />
    </>
  )
}
