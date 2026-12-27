import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react"
import type { AutomergeUrl } from "zerno-core"
import { useDocSelector, useDocuments } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useVisible } from "@/hooks/browser"
import type { RecentChannel } from "@/hooks/messages"
import {
  isOver,
  lastTouch,
  type NoteTouch,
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
  touch: NoteTouch
}

// Each has to be opened to know when it was edited
const OPENED_NOTES = 24

type Listed = Omit<RecentNote, "note" | "touch">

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
      // Every answer changes an event
      const isEvent = entry.info.kind === "event"
      const touch = lastTouch(entry.info, isEvent ? undefined : note)
      recent.push({ ...entry, note, touch })
    }
    return recent.sort((a, b) => b.touch.time - a.touch.time)
  }, [listed, notes])
}

// MARK: useStartReadingNotes

/** Until the channel was opened once, nothing in its notes is new */
export function useStartReadingNotes(channelUrl: AutomergeUrl): void {
  const { service, workspace } = useAppContext()
  const isMine = useDocSelector(workspace, (d) =>
    d.channelUrls.includes(channelUrl)
  )
  useEffect(() => {
    if (isMine) service.notes.startReading({ workspace, channelUrl })
  }, [service, workspace, channelUrl, isMine])
}

// MARK: useNoteNews

export type NoteNews = "New" | "Changed"

/** Tells what others did in a note since you had it open on any device */
export function useNoteNews(channelUrl: AutomergeUrl) {
  const { workspace, account } = useAppContext()
  const read = useDocSelector(workspace, (d) => d.notesRead?.[channelUrl])

  return useCallback(
    (args: {
      noteUrl: AutomergeUrl
      info: ZernoNoteInfo
      touch: NoteTouch
    }): NoteNews | undefined => {
      const { noteUrl, info, touch } = args
      // An event is a message too, and that one counts as unread
      if (!read || info.kind === "event" || touch.author === account) {
        return undefined
      }
      const seen = read.notes[noteUrl]
      if (touch.time <= (seen ?? read.since)) return undefined
      const isKnown = seen !== undefined || info.created <= read.since
      return isKnown || info.author === account ? "Changed" : "New"
    },
    [read, account]
  )
}

// MARK: useReadNote

/** The note counts as read while it is on the screen */
export function useReadNote(args: {
  channelUrl: AutomergeUrl
  noteUrl: AutomergeUrl
  info: ZernoNoteInfo | undefined
  note: ZernoNote | undefined
}): void {
  const { channelUrl, noteUrl, info, note } = args
  const { service, workspace, account } = useAppContext()
  const isVisible = useVisible()
  const isShown = isVisible && !!info && !!note
  const touch = info && note && lastTouch(info, note)

  const touchRef = useRef(touch)
  useLayoutEffect(() => {
    touchRef.current = touch
  })

  // Not at every change: a write stays in the workspace forever
  useLayoutEffect(() => {
    if (!isShown) return
    const markRead = () => {
      const { author, time: until } = touchRef.current!
      if (author === account) return
      service.notes.markRead({ workspace, channelUrl, noteUrl, until })
    }
    markRead()
    return markRead
  }, [service, workspace, account, channelUrl, noteUrl, isShown])
}
