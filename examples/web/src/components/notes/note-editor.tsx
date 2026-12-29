import {
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands"
import { EditorState } from "@codemirror/state"
import { EditorView, keymap, placeholder } from "@codemirror/view"
import type { AutomergeUrl } from "zerno-core"
import { useDocText, useZerno, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { InsertButton } from "@/components/notes/insert-button"
import { useEmbedCards } from "@/components/notes/embed-cards"
import type { Insert } from "@/components/notes/insert-list"
import { EventDialog, type EventDraft } from "@/components/events/event-dialog"
import { NoteDetails } from "@/components/notes/note-details"
import { SlashMenu } from "@/components/notes/slash-menu"
import { useNames } from "@/hooks/accounts"
import { useIsTouch } from "@/hooks/browser"
import { useOpenLink } from "@/hooks/links"
import { useLiveText, type LiveState } from "@/hooks/live-text"
import type { NotePresence } from "@/hooks/note-presence"
import { channelLink } from "@/lib/channel-link"
import { createEvent } from "@/lib/create-event"
import { fileText } from "@/lib/note-embeds"
import { runChange } from "@/lib/run-change"
import { chooseMetadata } from "@/lib/metadata"
import { saveFiles } from "@/lib/save-files"
import { prepareOrTell, useIsMetadataKept } from "@/hooks/files"
import {
  embeds,
  insertEmbeds,
  insertFiles,
  removeSlash,
  slashTyping,
  type Slash,
} from "@/lib/editor/embeds"
import { liveMarkdown } from "@/lib/editor/markdown"
import {
  editorPeople,
  showPeople,
  type EditorPerson,
} from "@/lib/editor/people"
import { findPlace } from "@/lib/live-text"
import {
  newBoard,
  type ChannelContent,
  type ZernoBoard,
  type ZernoChannel,
  type ZernoNote,
  type ZernoNoteInfo,
  type ZernoUnsentFile,
} from "@/service"
import { accountColor } from "@/utilities"
import { cn } from "cn"

import "@/lib/editor/editor.css"

// The same in the textarea and in the copy that gives it its height
const TITLE = "px-6 pt-6 pb-1 font-field text-xl leading-8 font-semibold"

const EDITOR = [
  EditorState.lineSeparator.of("\n"),
  EditorView.clipboardInputFilter.of((text) => text.replace(/\r\n?/g, "\n")),
  EditorView.lineWrapping,
  EditorView.contentAttributes.of({
    "aria-label": "Text",
    spellcheck: "true",
    autocorrect: "on",
    autocapitalize: "sentences",
  }),
  history(),
  keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
  editorPeople,
]

export interface NoteEditorProps {
  channel: DocHandle<ZernoChannel>
  notes: ChannelContent["notes"]
  info: ZernoNoteInfo
  note: DocHandle<ZernoNote>
  doc: ZernoNote
  canWrite: boolean
  people: NotePresence[]
  onShare: (state: LiveState) => void
}

export default function NoteEditor({
  channel,
  notes,
  info,
  note,
  doc,
  canWrite,
  people,
  onShare,
}: NoteEditorProps) {
  const zerno = useZerno()
  const { account, service } = useAppContext()
  const isMetadataKept = useIsMetadataKept()
  const nameOf = useNames()
  const open = useOpenLink()
  const isTouch = useIsTouch()
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const [title, setTitle] = useDocText(note, ["title"], titleRef, {
    message: account,
  })

  const [cards, show] = useEmbedCards()
  const photoInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isNewEventOpen, setIsNewEventOpen] = useState(false)
  const [slash, setSlash] = useState<Slash>()
  const wasFocused = useRef(false)

  const extensions = useMemo(() => {
    const empty = canWrite ? "Write something" : "Nothing here yet"
    return [
      EDITOR,
      placeholder(empty),
      embeds(show, open),
      liveMarkdown(open),
      slashTyping(setSlash),
    ]
  }, [open, canWrite, show])

  const { ref, editor, view, fresh } = useLiveText({
    handle: note,
    field: "text",
    device: zerno.identity.id,
    others: people,
    message: account,
    canWrite,
    extensions,
    onShare,
  })

  useLayoutEffect(() => {
    const shown: EditorPerson[] = []
    const colors = new Map<string /* Device */, string>()
    for (const { id, device, selection } of people) {
      const color = accountColor(id)
      colors.set(device, color)
      if (!selection) continue
      const start = findPlace(view, selection.start, device)
      const end = findPlace(view, selection.end, device)
      if (start === undefined || end === undefined) continue
      shown.push({ device, name: nameOf(id), color, start, end })
    }
    const words = fresh.map((words) => ({
      ...words,
      color: words.device && colors.get(words.device),
    }))
    editor.current!.dispatch({
      effects: showPeople.of({ people: shown, fresh: words }),
    })
  }, [editor, extensions, view, fresh, people, nameOf])

  // MARK: Inserting

  const insertTexts = async (
    texts: string[],
    put: (view: EditorView, texts: string[]) => void
  ) => {
    const view = editor.current
    // Left while a file was being sent
    if (!view) {
      await service.notes.append({
        note,
        text: texts.join("\n"),
        author: account,
      })
      return
    }
    put(view, texts)
    if (!isTouch) view.focus()
  }

  const insertNote = (noteUrl: AutomergeUrl) => {
    const href = channelLink({ channelUrl: channel.url, notes: noteUrl })
    return insertTexts([href], insertEmbeds)
  }

  const addFiles = (picked: File[]) =>
    runChange("add the files", async () => {
      const prepared: ZernoUnsentFile[] = []
      for (const original of picked) {
        const file = await prepareOrTell(original)
        if (file) prepared.push(chooseMetadata(file, isMetadataKept))
      }
      if (prepared.length === 0) return
      const files = await saveFiles(service, channel, account, prepared)
      const texts = files.map((file) => fileText(channel.url, file))
      await insertTexts(texts, insertFiles)
    })

  const create = (title: string, board?: ZernoBoard) =>
    runChange(`create a ${board ? "board" : "note"}`, async () => {
      const note = { ...(board ?? { text: "" }), title }
      await insertNote(
        await service.notes.create({ channel, author: account, note })
      )
    })

  const saveEvent = async (draft: EventDraft) => {
    let isSaved = false
    await runChange("create the event", async () => {
      const eventUrl = await createEvent(service, channel, account, draft)
      isSaved = true
      await insertNote(eventUrl)
      // Everyone answers in the chat
      const content = channelLink({ channelUrl: channel.url, notes: eventUrl })
      await service.messages.send({ channel, author: account, content })
    })
    return isSaved
  }

  const insert = (what: Insert) => {
    const view = editor.current!
    // A note that you did not write in goes on at its end
    if (!wasFocused.current) {
      view.dispatch({ selection: { anchor: view.state.doc.length } })
    }
    if (slash) removeSlash(view)
    if ("noteUrl" in what) {
      insertNote(what.noteUrl)
      return
    }
    switch (what.create) {
      case "photo":
        photoInputRef.current!.click()
        break
      case "file":
        fileInputRef.current!.click()
        break
      case "note":
        create(what.title)
        break
      case "board":
        create(what.title, newBoard())
        break
      case "event":
        setIsNewEventOpen(true)
        break
    }
  }

  const takeFiles = (e: ClipboardEvent | DragEvent, data: DataTransfer) => {
    const files = [...data.files]
    if (!canWrite || files.length === 0) return
    // Text copied from an office app comes with a picture of itself
    if (data.getData("text/plain")) return
    e.preventDefault()
    addFiles(files)
  }

  const fileInput = {
    type: "file",
    multiple: true,
    hidden: true,
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      addFiles([...(e.target.files ?? [])])
      // Picking the same file again is a change too
      e.target.value = ""
    },
  }

  const isNew = useRef(!doc.title && !doc.text)
  useEffect(() => {
    if (isNew.current) titleRef.current?.focus()
  }, [])

  const source = { notes, noteUrl: note.url }
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto">
        <div className="relative shrink-0">
          <div
            aria-hidden
            className={cn(
              TITLE,
              "pointer-events-none wrap-break-word whitespace-pre-wrap text-transparent select-none"
            )}
          >
            {title}
            {"\u200b"}
          </div>
          <textarea
            ref={titleRef}
            data-emoji-codes
            rows={1}
            value={title}
            readOnly={!canWrite}
            onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return
              e.preventDefault()
              editor.current?.focus()
            }}
            aria-label="Title"
            placeholder={canWrite ? "Title" : "Untitled"}
            className={cn(
              TITLE,
              "absolute inset-0 size-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-muted-foreground/60"
            )}
          />
        </div>
        <div
          ref={ref}
          data-takes-files={canWrite || undefined}
          onFocus={() => (wasFocused.current = true)}
          onPasteCapture={(e) => takeFiles(e, e.clipboardData)}
          onDropCapture={(e) => {
            const view = editor.current!
            const place = { x: e.clientX, y: e.clientY }
            if (e.dataTransfer.files.length > 0) {
              view.dispatch({
                selection: { anchor: view.posAtCoords(place, false) },
              })
              wasFocused.current = true
            }
            takeFiles(e, e.dataTransfer)
          }}
          className="live-text note-text flex-1 shrink-0 text-base leading-7"
        />
      </div>
      {cards}
      <input ref={photoInputRef} accept="image/*" {...fileInput} />
      <input ref={fileInputRef} {...fileInput} />
      <EventDialog
        channelUrl={channel.url}
        open={isNewEventOpen}
        setOpen={setIsNewEventOpen}
        onSave={saveEvent}
      />
      {slash && <SlashMenu {...source} slash={slash} onInsert={insert} />}
      <NoteDetails info={info} note={doc}>
        {canWrite && <InsertButton {...source} onInsert={insert} />}
      </NoteDetails>
    </>
  )
}
