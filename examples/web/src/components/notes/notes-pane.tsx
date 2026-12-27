import { useMemo } from "react"
import type { AutomergeUrl } from "zerno-core"
import { useDocHandle, type DocHandle } from "zerno-react"

import { DeletedNotes } from "@/components/notes/deleted-notes"
import { NoteList } from "@/components/notes/note-list"
import { NoteView } from "@/components/notes/note-view"
import { SidePane } from "@/components/side-pane"
import { useCanWrite } from "@/hooks/channels"
import { useNotePresence } from "@/hooks/note-presence"
import { isBoardView } from "@/hooks/navigation"
import type { NotesView } from "@/lib/channel-link"
import type { ChannelContent, ZernoChannel } from "@/service"
import { changeSettings, settings } from "@/settings"

export interface NotesPaneProps {
  channelUrl: AutomergeUrl
  notes: ChannelContent["notes"]
  view: NotesView
}

/** The notes of the channel next to its chat, or over it on a small screen */
export function NotesPane({ channelUrl, notes, view }: NotesPaneProps) {
  const channel = useDocHandle<ZernoChannel>(channelUrl, { suspense: false })
  const isBoard = isBoardView(view, notes)

  return (
    <SidePane
      label="Pages"
      isWide={isBoard}
      width={settings.notesWidth}
      onResize={(notesWidth) => changeSettings({ notesWidth })}
    >
      {channel && <Notes channel={channel} notes={notes} view={view} />}
    </SidePane>
  )
}

function Notes({
  channel,
  notes,
  view,
}: {
  channel: DocHandle<ZernoChannel>
  notes: ChannelContent["notes"]
  view: NotesView
}) {
  const canWrite = useCanWrite(channel.url)
  const noteUrl = view === "list" || view === "deleted" ? undefined : view
  const [people, share] = useNotePresence(channel, noteUrl)
  const here = useMemo(
    () => people.filter((person) => person.noteUrl === noteUrl),
    [people, noteUrl]
  )

  if (view === "deleted") {
    return <DeletedNotes channel={channel} notes={notes} canWrite={canWrite} />
  }
  if (!noteUrl) {
    return (
      <NoteList
        channel={channel}
        notes={notes}
        canWrite={canWrite}
        people={people}
      />
    )
  }
  return (
    <NoteView
      key={noteUrl}
      channel={channel}
      noteUrl={noteUrl}
      notes={notes}
      info={notes[noteUrl]}
      canWrite={canWrite}
      people={here}
      onShare={share}
    />
  )
}
