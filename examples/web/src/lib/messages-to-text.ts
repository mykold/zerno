import { labelMentions } from "@/lib/mentions"
import { messageText, type ZernoMessage } from "@/service"
import { formatDateTime, formatTimestamp } from "@/utilities"

/** Names and times only tell several authors apart */
export function messagesToText(
  messages: ZernoMessage[],
  nameOf: (id: string) => string
): string {
  const authors = new Set(messages.map((message) => message.author))
  const days = new Set(
    messages.map((message) => new Date(message.createdAt).toDateString())
  )

  const lines: string[] = []
  let author: string | undefined
  for (const message of messages) {
    if (authors.size > 1 && message.author !== author) {
      author = message.author
      let time = formatTimestamp(message.createdAt).time
      if (days.size > 1) time = formatDateTime(message.createdAt)
      if (lines.length > 0) lines.push("")
      lines.push(`${nameOf(author)}, ${time}`)
    }
    lines.push(labelMentions(messageText(message), nameOf))
    for (const option of message.poll?.options ?? []) lines.push(`- ${option}`)
  }
  return lines.join("\n")
}
