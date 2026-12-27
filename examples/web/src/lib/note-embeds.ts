import {
  fileLink,
  parseFileLink,
  sharedNote,
  type FileLink,
  type NoteLink,
} from "./channel-link.js"
import type { ZernoFile } from "../service/files.js"

// A line with nothing but the address of a note, or with links to files and
// photos, is shown as cards. The text of the note keeps only the addresses.

/** A note, or a file of the channel, in the text of a note */
export type NoteEmbed = { note: NoteLink } | { file: FileLink }

export interface EmbedPlace {
  from: number /* in the line */
  to: number
  embed: NoteEmbed
}

const FILE = /!?\[[^\]]*\]\((\S+?)\)/g

/** What is in the line, when there is nothing else in it */
export function embedsIn(line: string): EmbedPlace[] {
  const note = sharedNote(line)
  if (note) return [{ from: 0, to: line.length, embed: { note } }]
  // Most lines are not links, and there are many of them
  if (!line.includes("](")) return []

  const places: EmbedPlace[] = []
  let end = 0
  for (const match of line.matchAll(FILE)) {
    const file = parseFileLink(match[1])
    if (!file || line.slice(end, match.index).trim()) return []
    end = match.index + match[0].length
    places.push({ from: match.index, to: end, embed: { file } })
  }
  if (line.slice(end).trim()) return []
  return places
}

/** The text that shows the file */
export function fileText(
  channelUrl: FileLink["channelUrl"],
  file: ZernoFile
): string {
  // They would end the name
  const name = file.name.replace(/[[\]\\\n]/g, " ")
  const link = `[${name}](${fileLink({ channelUrl, file })})`
  return file.photo ? `!${link}` : link
}

/** The files in the text of a note */
export function filesIn(text: string): ZernoFile[] {
  const files: ZernoFile[] = []
  for (const line of text.split("\n")) {
    for (const { embed } of embedsIn(line)) {
      if ("file" in embed) files.push(embed.file.file)
    }
  }
  return files
}
