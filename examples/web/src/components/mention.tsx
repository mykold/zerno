import type { Components } from "react-markdown"

import { EmojiText } from "@/components/emoji"
import { AccountLink } from "@/components/account-name"
import { useNames } from "@/hooks/use-profiles"

// Messages store mentions as `@<identifier>`, names are only yours
export const MENTION_PATTERN = /@([0-9a-f]{64})\b/g

const MENTION_HREF = "#mention-"

/** Turns mentions into markdown links that {@link mentionComponents} renders */
export function linkMentions(content: string): string {
  return content.replace(MENTION_PATTERN, `[@$1](${MENTION_HREF}$1)`)
}

/** Plain text with mentions as names, for previews and search */
export function labelMentions(
  content: string,
  nameOf: (id: string) => string
): string {
  return content.replace(MENTION_PATTERN, (_, id: string) => `@${nameOf(id)}`)
}

export function mentions(content: string): string[] {
  return [...content.matchAll(MENTION_PATTERN)].map((match) => match[1])
}

export const mentionComponents: Components = {
  a: ({ children, href, ...props }) => {
    if (href?.startsWith(MENTION_HREF)) {
      return <Mention id={href.slice(MENTION_HREF.length)} />
    }
    if (!href) return <>{children}</>
    return (
      <a {...props} href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    )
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
  return <EmojiText text={labelMentions(content, useNames())} />
}
