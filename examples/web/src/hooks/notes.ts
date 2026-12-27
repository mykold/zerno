import { useMemo } from "react"
import type { AutomergeUrl } from "zerno-core"
import { useDocuments } from "zerno-react"

import type { RecentChannel } from "@/hooks/messages"
import {
  isOver,
  lastEdit,
  type ZernoChannel,
  type ZernoNote,
  type ZernoNoteInfo,
} from "@/service"

export interface RecentNote {
  noteUrl: AutomergeUrl
  note: ZernoNote
  info: ZernoNoteInfo
  channelUrl: AutomergeUrl
  channel: ZernoChannel
  editedAt: number /* ms */
}

// Each has to be opened to know when it was edited
const OPENED_NOTES = 24

type Listed = Omit<RecentNote, "note" | "editedAt">

/**
 * The notes, boards and events of the channels, those edited last come first.
 * Events that are over only with `all`
 */
export function useRecentNotes(
  channels: RecentChannel[],
  { all = false } = {}
): RecentNote[] {
  const listed = useMemo(() => {
    const listed: Listed[] = []
    for (const { channelUrl, channel, content } of channels) {
      for (const [url, info] of Object.entries(content.notes)) {
        if (info.removed) continue
        if (!all && info.when && isOver(info.when)) continue
        const noteUrl = url as AutomergeUrl
        listed.push({ noteUrl, info, channelUrl, channel })
      }
    }
    listed.sort((a, b) => b.info.created - a.info.created)
    return all ? listed : listed.slice(0, OPENED_NOTES)
  }, [channels, all])
  const noteUrls = useMemo(() => listed.map((n) => n.noteUrl), [listed])
  const [notes] = useDocuments<ZernoNote>(noteUrls, { suspense: false })

  return useMemo(() => {
    const recent: RecentNote[] = []
    for (const entry of listed) {
      const note = notes.get(entry.noteUrl)
      if (!note) continue
      const editedAt = lastEdit(note)?.time ?? entry.info.created
      recent.push({ ...entry, note, editedAt })
    }
    return recent.sort((a, b) => b.editedAt - a.editedAt)
  }, [listed, notes])
}
