import { AccountAvatar } from "@/components/account-avatar"
import { AccountName } from "@/components/account-name"
import { MentionLabels } from "@/components/mention"
import { messageText, type ZernoMessage } from "@/service"
import { accountColor } from "@/utilities"
import { useChat } from "./chat-provider"

export interface ReplyQuoteProps {
  /** `null` when the message was deleted or its list is still encrypted */
  message: ZernoMessage | null
}

/** Discord style: a spine from the avatar up to the replied message */
export function ReplyQuote({ message }: ReplyQuoteProps) {
  const { jumpTo } = useChat()
  return (
    <div className="relative mb-1 flex min-w-0 ps-10 text-xs">
      <span className="absolute start-4 top-1/2 -bottom-1 w-5 rounded-tl-md border-s-2 border-t-2 border-muted-foreground/40" />
      {message ? (
        <button
          type="button"
          onClick={() => jumpTo(message.id)}
          className="group/quote flex max-w-[min(80%,40rem)] min-w-0 cursor-pointer items-center gap-1.5 text-start"
        >
          <AccountAvatar id={message.author} className="size-4" />
          <span
            className="shrink-0 font-medium"
            style={{ color: accountColor(message.author, true) }}
          >
            <AccountName id={message.author} />
          </span>
          <span className="min-w-0 truncate text-muted-foreground group-hover/quote:text-foreground">
            <MentionLabels content={messageText(message)} />
          </span>
        </button>
      ) : (
        <p className="text-muted-foreground italic">
          Original message is unavailable
        </p>
      )}
    </div>
  )
}
