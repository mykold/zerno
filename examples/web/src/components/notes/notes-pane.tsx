import { useMemo } from "react"
import type { AutomergeUrl } from "zerno-core"
import { useDocHandle, type DocHandle } from "zerno-react"

import { DeletedNotes } from "@/components/notes/deleted-notes"
import { NoteList } from "@/components/notes/note-list"
import { NoteView } from "@/components/notes/note-view"
import { SidePane } from "@/components/side-pane"
import { useCanWrite } from "@/hooks/channels"
import { useNotePresence } from "@/hooks/note-presence"
import { isBoardView, type NotesView } from "@/hooks/navigation"
import type { ChannelContent, ZernoChannel } from "@/service"
import { changeSettings, settings } from "@/settings"

export interface NotesPaneProps {
  channelUrl: AutomergeUrl
  notes: ChannelContent["notes"]
  view: NotesView
}

/** The notes of the channel next to its chat, or over it on a small screen */
export function NotesPane({ channelUrl, notes, view }: NotesPaneProps) {
  const handle = useDocHandle<ZernoChannel>(channelUrl, { suspense: false })
  const isBoard = isBoardView(view, notes)

  return (
    <SidePane
      label="Notes"
      isWide={isBoard}
      width={settings.notesWidth}
      onResize={(notesWidth) => changeSettings({ notesWidth })}
    >
      {handle && <Notes handle={handle} notes={notes} view={view} />}
    </SidePane>
  )
}

function Notes({
  handle,
  notes,
  view,
}: {
  handle: DocHandle<ZernoChannel>
  notes: ChannelContent["notes"]
  view: NotesView
}) {
  const canWrite = useCanWrite(handle.url)
  const note = view === "list" || view === "deleted" ? undefined : view
  const [people, share] = useNotePresence(handle, note)
  const here = useMemo(
    () => people.filter((person) => person.note === note),
    [people, note]
  )

  if (view === "deleted") {
    return <DeletedNotes channel={handle} notes={notes} canWrite={canWrite} />
  }
  if (!note) {
    return (
      <NoteList
        channel={handle}
        notes={notes}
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
      info={notes[note]}
      canWrite={canWrite}
      people={here}
      onShare={share}
    />
  )
}
