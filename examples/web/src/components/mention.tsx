import type { Components } from "react-markdown"

import { EmojiText } from "@/components/emoji"
import { AccountLink } from "@/components/account-name"
import { MessageLink } from "@/components/message-link"
import { useNames } from "@/hooks/accounts"
import { MENTION_HREF, previewOf } from "@/lib/mentions"

export const mentionComponents: Components = {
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

export function MentionLabels({ content }: { content: string }) {
  return <EmojiText text={previewOf(content, useNames())} />
}
