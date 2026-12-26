import { sharedNote } from "@/lib/channel-link"
import type { ZernoMessage } from "@/service"

// Messages store mentions as `@<account id>`, names are only yours
export const MENTION_PATTERN = /@([0-9a-f]{64})\b/g

export const MENTION_HREF = "#mention-"

/** Turns mentions into markdown links that `mentionComponents` renders */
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

/** The same for where a message is only mentioned */
export function previewOf(
  content: string,
  nameOf: (id: string) => string
): string {
  if (sharedNote(content)) return "Shared a note"
  return labelMentions(content, nameOf)
}

/** Who the message calls. A forwarded one called people where it was written */
export function mentionsIn({ content, forwarded }: ZernoMessage): string[] {
  if (forwarded) return []
  return [...content.val.matchAll(MENTION_PATTERN)].map((match) => match[1])
}
