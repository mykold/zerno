import type { Components } from "react-markdown"

import { useAppContext } from "@/app-context"
import { EmojiText } from "@/components/emoji"
import { AccountLink } from "@/components/account-name"
import { MessageLink } from "@/components/message-link"
import { Markdown } from "@/components/ui/markdown"
import { useNames } from "@/hooks/accounts"
import type { NoteLink } from "@/lib/channel-link"
import { linkMentions, MENTION_HREF, previewOf } from "@/lib/mentions"

const mentionComponents: Components = {
  a: ({ children, href }) => {
    if (href?.startsWith(MENTION_HREF)) {
      return <Mention id={href.slice(MENTION_HREF.length)} />
    }
    if (!href) return <>{children}</>
    return <MessageLink href={href}>{children}</MessageLink>
  },
}

export function Mention({ id }: { id: string }) {
  return (
    <span className="rounded bg-blue-500/15 px-1 font-medium text-blue-600 dark:text-blue-300">
      @<AccountLink id={id} />
    </span>
  )
}

/** A message with its links and the people it mentions */
export function MentionMarkdown({ content }: { content: string }) {
  return (
    <Markdown components={mentionComponents}>{linkMentions(content)}</Markdown>
  )
}

/** The same as one line of text */
export function MentionLabels({ content }: { content: string }) {
  const { service } = useAppContext()
  const kindOf = (link: NoteLink) => service.notes.kindOf(link)
  return <EmojiText text={previewOf(content, useNames(), kindOf)} />
}
