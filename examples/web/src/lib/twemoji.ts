export const EMOJI_PATTERN = new RegExp("(\\p{RGI_Emoji})", "v")

export function emojiUrl(emoji: string): string {
  if (!emoji.includes("‍")) emoji = emoji.replaceAll("️", "")

  const codePoints = []
  for (const char of emoji) codePoints.push(char.codePointAt(0)!.toString(16))
  return `/emoji/${codePoints.join("-")}.svg`
}
