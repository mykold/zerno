import { sharedNote } from "@/lib/channel-link"
import type { ZernoMessage } from "@/service"

/**
 * Not someone else's words, nor a question that people voted on. A link alone
 * is a card, and what it shows is edited there
 */
export function canEditMessage(message: ZernoMessage): boolean {
  if (message.forwarded || message.poll) return false
  return !sharedNote(message.content.val)
}
