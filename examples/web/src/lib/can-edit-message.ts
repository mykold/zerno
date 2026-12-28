import { sharedNote } from "@/lib/channel-link"
import { isSticker, type ZernoMessage } from "@/service"

/**
 * Not someone else's words, nor a question that people voted on, nor a sticker
 * without text. A link alone
 * is a card, and what it shows is edited there
 */
export function canEditMessage(message: ZernoMessage): boolean {
  if (message.forwarded || message.poll) return false
  if (!message.content.val && message.files?.some(isSticker)) return false
  return !sharedNote(message.content.val)
}
