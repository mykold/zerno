import { useMemo } from "react"
import { Power, type AutomergeUrl } from "zerno-core"
import { useDocHandle, usePower, type DocHandle } from "zerno-react"

import { NoteList } from "@/components/notes/note-list"
import { NoteView } from "@/components/notes/note-view"
import { SidePane } from "@/components/side-pane"
import { useNotePresence } from "@/hooks/use-note-presence"
import type { NotesView } from "@/hooks/use-notes-view"
import type { ZernoChannel } from "@/service"
import { changeSettings, settings } from "@/settings"

export interface NotesPaneProps {
  channelUrl: AutomergeUrl
  channel: ZernoChannel
  view: NotesView
}

/** The notes of the channel next to its chat, or over it on a small screen */
export function NotesPane({ channelUrl, channel, view }: NotesPaneProps) {
  const handle = useDocHandle<ZernoChannel>(channelUrl, { suspense: false })

  return (
    <SidePane
      label="Notes"
      width={settings.notesWidth}
      onResize={(notesWidth) => changeSettings({ notesWidth })}
    >
      {handle && <Notes handle={handle} channel={channel} view={view} />}
    </SidePane>
  )
}

function Notes({
  handle,
  channel,
  view,
}: {
  handle: DocHandle<ZernoChannel>
  channel: ZernoChannel
  view: NotesView
}) {
  const canWrite = !!usePower(handle.url)?.atLeast(Power.edit())
  const note = view === "list" ? undefined : view
  const [people, share] = useNotePresence(handle, note, canWrite)
  const here = useMemo(
    () => people.filter((person) => person.note === note),
    [people, note]
  )

  if (!note) {
    return (
      <NoteList
        channel={handle}
        notes={channel.notes}
        canWrite={canWrite}
        people={people}
      />
    )
  }
  return (
    <NoteView
      key={note}
      channel={handle}
      url={note}
      info={channel.notes?.[note]}
      canWrite={canWrite}
      people={here}
      onShare={share}
    />
  )
}
