import React, { useRef, useState } from "react"
import { SendHorizontalIcon, SmileIcon } from "lucide-react"
import { toast } from "sonner"
import { cn } from "cn"
import { useDocSelector, useDocText, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { showUndoToast } from "@/components/app-toast"
import { AddMenu } from "@/components/channel/add-menu"
import { useMentionPicker } from "@/components/channel/mention-picker"
import { NewPollDialog } from "@/components/channel/new-poll-dialog"
import { ReplyPreview } from "@/components/channel/reply-preview"
import { setText } from "@/components/channel/suggestion-picker"
import { TypingLine } from "@/components/channel/typing-line"
import { RecordButton, RecordingBar } from "@/components/channel/recording"
import { UnsentFiles } from "@/components/channel/unsent-files"
import { EventDialog, type EventDraft } from "@/components/events/event-dialog"
import { EmojiPopover } from "@/components/chat/emoji-popover"
import { StickerPicker } from "@/components/stickers"
import { EmojiText } from "@/components/emoji"
import { LiveInput } from "@/components/live-input"
import { Button } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useNames } from "@/hooks/accounts"
import { useIsTouch, useTypeAnywhere } from "@/hooks/browser"
import { useSavedUrl } from "@/hooks/channels"
import {
  useDroppedFiles,
  useIsMetadataKept,
  useUnsentFiles,
} from "@/hooks/files"
import { useAskAboutStores } from "@/hooks/file-stores"
import { useMessageEditing } from "@/hooks/message-editing"
import { useSend } from "@/hooks/messages"
import { useNotesView, useOpenMessage } from "@/hooks/navigation"
import { useTyping } from "@/hooks/presence"
import { useUnsentSticker, type UnsentSticker } from "@/hooks/stickers"
import { useVoiceRecorder } from "@/hooks/voice"
import { useAddVoiceTexts } from "@/hooks/voice-text"
import { channelLink } from "@/lib/channel-link"
import { createEvent } from "@/lib/create-event"
import { fileUrl } from "@/lib/file-url"
import { chooseMetadata } from "@/lib/metadata"
import { saveFiles } from "@/lib/save-files"
import { canRecord } from "@/lib/voice-recorder"
import {
  DRAFT_PAUSE_MS,
  newBoard,
  type ZernoBoard,
  type ZernoChannel,
  type ZernoPoll,
  type ZernoUnsentFile,
} from "@/service"

const FOOTER =
  "shrink-0 px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6"

export function ComposerSkeleton() {
  return (
    <footer className={FOOTER}>
      <div className="h-5" />
      <Skeleton className="h-10 w-full rounded-2xl" />
    </footer>
  )
}

// MARK: Composer

export interface ComposerProps {
  channel: DocHandle<ZernoChannel>
}

export function Composer({ channel }: ComposerProps) {
  const { service, workspace, account } = useAppContext()
  const {
    startEditing,
    replyToId,
    replyingTo,
    stopReplying,
    composerRef,
    lastOwnMessageIdRef,
  } = useMessageEditing()
  const [content, setContent] = useDocText(
    workspace,
    ["drafts", channel.url, "content"],
    composerRef,
    { pause: DRAFT_PAUSE_MS }
  )
  const isTouch = useIsTouch()
  useTypeAnywhere(composerRef, !isTouch)

  const channelName = useDocSelector(channel, (d) => d.name)
  const isSaved = useSavedUrl() === channel.url
  const typers = useTyping(channel, content.trim())
  const nameOf = useNames()
  const openMessage = useOpenMessage()
  const notesView = useNotesView()
  const send = useSend(channel)

  const mentionPicker = useMentionPicker(
    channel,
    content,
    setContent,
    composerRef
  )

  const unsent = useUnsentFiles(channel)
  useAskAboutStores(channel.url)
  const isMetadataKept = useIsMetadataKept()
  const [sticker, setSticker] = useUnsentSticker(channel.url)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const addFiles = (files: File[]) => {
    composerRef.current?.focus()
    unsent.add(files)
  }
  const isDragging = useDroppedFiles(addFiles)
  const [isNewPollOpen, setIsNewPollOpen] = useState(false)
  const [isNewEventOpen, setIsNewEventOpen] = useState(false)

  const isEmpty = !content.trim() && !sticker && unsent.files.length === 0
  const canSend = !isEmpty && unsent.preparing.length === 0

  // Left in the middle of it, the recording waits here like a picked file
  const recorder = useVoiceRecorder((voice) => unsent.restore([voice]))

  const [checkedId, setCheckedId] = useState<string>()
  const addVoiceTexts = useAddVoiceTexts()

  // MARK: Sending

  const sendMessage = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!canSend) return

    // Cleared before sending, which takes a moment: the next message may
    // already be typed by the time it is sent
    const message = mentionPicker.toMessage(content.trim())
    const draft = { workspace, channelUrl: channel.url }
    const { files } = unsent
    const chosen = files.map((file) => chooseMetadata(file, isMetadataKept))
    service.drafts.clear(draft)
    setContent("")
    unsent.clear()
    setSticker(undefined)
    try {
      const saved = await saveFiles(service, channel, account, chosen)
      if (sticker) saved.unshift(await sticker.load())
      const listUrl = await send({
        content: message,
        replyTo: replyToId,
        files: saved,
      })
      addVoiceTexts(listUrl, chosen)
    } catch (e) {
      setContent(content)
      unsent.restore(files)
      setSticker(sticker)
      service.drafts.reply({ ...draft, replyTo: replyToId })
      if ((e as Error).name === "AbortError") return
      toast.error("Could not send message", {
        description: (e as Error).message,
      })
    }
  }

  const sendVoice = async () => {
    const voice = await recorder.finish()
    const draft = { workspace, channelUrl: channel.url }
    service.drafts.clear(draft)
    if (!isTouch) composerRef.current?.focus()
    try {
      const listUrl = await send({
        content: "",
        replyTo: replyToId,
        files: await saveFiles(service, channel, account, [voice]),
      })
      addVoiceTexts(listUrl, [voice])
    } catch (e) {
      unsent.restore([voice])
      service.drafts.reply({ ...draft, replyTo: replyToId })
      toast.error("Could not send the voice message", {
        description: (e as Error).message,
      })
    }
  }

  // It waits with the files, where its text can be corrected
  const checkVoice = async () => {
    const voice = await recorder.finish()
    setCheckedId(voice.id)
    unsent.restore([voice])
    if (!isTouch) composerRef.current?.focus()
  }

  const deleteVoice = async () => {
    const voice = await recorder.finish()
    if (!isTouch) composerRef.current?.focus()
    showUndoToast({
      title: "Deleted the recording",
      onUndo: () => unsent.restore([voice]),
    })
  }

  // At once and alone, what is typed stays
  const makeSticker = async (file: ZernoUnsentFile, photoId: string) => {
    await service.stickers.keep({ workspace, file })
    unsent.remove(photoId)
    setSticker({
      hash: file.sticker!,
      picture: fileUrl(file.id, [file.bytes], file.type),
      load: () => service.stickers.save({ channel, author: account, file }),
    })
  }

  const sendSticker = async ({ load }: UnsentSticker) => {
    setSticker(undefined)
    if (replyToId) stopReplying()
    try {
      await send({ content: "", replyTo: replyToId, files: [await load()] })
    } catch (e) {
      service.drafts.reply({
        workspace,
        channelUrl: channel.url,
        replyTo: replyToId,
      })
      toast.error("Could not send the sticker", {
        description: (e as Error).message,
      })
    }
  }

  const createNote = async (board?: ZernoBoard) => {
    try {
      const noteUrl = await service.notes.create({
        channel,
        author: account,
        note: board,
      })
      await send({
        content: channelLink({ channelUrl: channel.url, notes: noteUrl }),
      })
      notesView.open(noteUrl)
    } catch (e) {
      toast.error(`Could not create a ${board ? "board" : "note"}`, {
        description: (e as Error).message,
      })
    }
  }

  const sendPoll = async (question: string, poll: ZernoPoll) => {
    try {
      await send({ content: question, poll })
    } catch (e) {
      toast.error("Could not send the poll", {
        description: (e as Error).message,
      })
      return false
    }
    return true
  }

  const sendEvent = async (draft: EventDraft) => {
    try {
      const eventUrl = await createEvent(service, channel, account, draft)
      await send({
        content: channelLink({ channelUrl: channel.url, notes: eventUrl }),
      })
    } catch (e) {
      toast.error("Could not send the event", {
        description: (e as Error).message,
      })
      return false
    }
    return true
  }

  // MARK: Typing

  // Goes in at the caret, which then moves past it for the next one
  const insertEmoji = (emoji: string) => {
    const { selectionStart, selectionEnd } = composerRef.current!
    const before = content.slice(0, selectionStart) + emoji
    const after = content.slice(selectionEnd)
    setText(composerRef, setContent, before + after, before.length)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (mentionPicker.onKeyDown(e)) return

    if (e.key === "Escape" && replyToId !== undefined) {
      e.preventDefault()
      stopReplying()
      return
    }

    const lastOwnId = lastOwnMessageIdRef.current
    if (e.key === "ArrowUp" && !e.shiftKey && !content && lastOwnId) {
      e.preventDefault()
      startEditing(lastOwnId)
      return
    }

    // On a phone it only makes a new line
    if (e.key !== "Enter" || isTouch) return
    if (e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    e.currentTarget.closest("form")!.requestSubmit()
  }

  let placeholder = `Message #${channelName}`
  if (isSaved) placeholder = "Write to yourself"
  if (replyingTo) placeholder = `Reply to ${nameOf(replyingTo.author)}`

  return (
    <footer className={FOOTER}>
      {isDragging && <DropHint channelName={channelName} />}
      <div className="flex h-5 items-center gap-3 text-xs text-muted-foreground">
        <TypingLine ids={typers} />
        {!isTouch && content.trim() && <NewLineHint />}
      </div>
      <form onSubmit={sendMessage} className="relative">
        <div className="absolute inset-x-0 bottom-full mb-1">
          {mentionPicker.list}
        </div>
        <div className="rounded-2xl border bg-[color-mix(in_oklab,var(--muted)_40%,var(--background))] transition-[border-color,box-shadow] focus-within:border-ring/60 focus-within:ring-3 focus-within:ring-ring/15">
          {replyingTo !== undefined && (
            <ReplyPreview
              message={replyingTo}
              onShow={() => openMessage(replyToId!)}
              onCancel={stopReplying}
            />
          )}
          <UnsentFiles
            sticker={sticker}
            files={unsent.files}
            preparing={unsent.preparing}
            checkedId={checkedId}
            onChange={unsent.change}
            onMetadata={unsent.chooseMetadata}
            onSticker={makeSticker}
            onRemove={unsent.remove}
            onRemoveSticker={() => {
              setSticker(undefined)
              composerRef.current?.focus()
            }}
          />
          {recorder.levels && (
            <RecordingBar
              levels={recorder.levels}
              onDelete={deleteVoice}
              onCheck={checkVoice}
              onSend={sendVoice}
            />
          )}
          <div
            className={cn(
              "flex items-end gap-0.5 p-1",
              recorder.levels && "hidden"
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                addFiles([...(e.target.files ?? [])])
                // Picking the same file again is a change too
                e.target.value = ""
              }}
            />
            <AddMenu
              onFiles={() => fileInputRef.current!.click()}
              onNote={() => createNote()}
              onBoard={() => createNote(newBoard())}
              onPoll={isSaved ? undefined : () => setIsNewPollOpen(true)}
              onEvent={isSaved ? undefined : () => setIsNewEventOpen(true)}
            />
            <LiveInput
              ref={composerRef}
              value={content}
              onChange={(field) => setContent(field.value)}
              onSelect={mentionPicker.trackCaret}
              onKeyDown={handleKeyDown}
              label="Message"
              placeholder={placeholder}
              data-tour="message-input"
              className="scrollbar-none max-h-40 min-h-8 min-w-0 flex-1 overflow-y-auto px-2 py-1 text-base md:py-1.5 md:text-sm"
            />
            <EmojiButton
              onPick={insertEmoji}
              stickers={(close) => (
                <StickerPicker
                  channel={channel}
                  onPick={setSticker}
                  onSend={sendSticker}
                  onClose={close}
                />
              )}
              onClose={() => composerRef.current?.focus()}
            />
            {canRecord && isEmpty && unsent.preparing.length === 0 ? (
              <RecordButton
                disabled={recorder.isStarting}
                onClick={recorder.start}
              />
            ) : (
              <Button
                type="submit"
                variant={canSend ? "default" : "ghost"}
                size="icon"
                aria-label="Send"
                disabled={!canSend}
                // Keeps focus (and the on-screen keyboard) in the textarea
                onPointerDown={(e) => e.preventDefault()}
                className="rounded-xl text-muted-foreground transition-colors enabled:text-primary-foreground"
              >
                <SendHorizontalIcon />
              </Button>
            )}
          </div>
        </div>
      </form>
      <NewPollDialog
        open={isNewPollOpen}
        setOpen={setIsNewPollOpen}
        onSend={sendPoll}
      />
      <EventDialog
        channelUrl={channel.url}
        open={isNewEventOpen}
        setOpen={setIsNewEventOpen}
        onSave={sendEvent}
      />
    </footer>
  )
}

// MARK: Its parts

function DropHint({ channelName }: { channelName: string }) {
  return (
    <div className="pointer-events-none absolute inset-2 z-40 grid animate-in place-items-center rounded-2xl border-2 border-dashed border-ring bg-background/85 text-sm font-medium duration-100 fade-in">
      <span>
        Drop files to add them to #<EmojiText text={channelName} />
      </span>
    </div>
  )
}

function NewLineHint() {
  return (
    <span className="flex shrink-0 items-center gap-1 max-sm:hidden">
      <KbdGroup>
        <Kbd className="h-4">Shift</Kbd>
        <Kbd className="h-4">Enter</Kbd>
      </KbdGroup>
      new line
    </span>
  )
}

interface EmojiButtonProps {
  onPick: (emoji: string) => void
  stickers: (close: () => void) => React.ReactNode
  onClose: () => void
}

function EmojiButton({ onPick, stickers, onClose }: EmojiButtonProps) {
  return (
    <Tooltip>
      <EmojiPopover
        onPick={onPick}
        closeOnPick={false}
        stickers={stickers}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          onClose()
        }}
      >
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Emoji"
            className="rounded-xl text-muted-foreground hover:text-foreground"
          >
            <SmileIcon />
          </Button>
        </TooltipTrigger>
      </EmojiPopover>
      <TooltipContent side="top" className="text-xs">
        Emoji
      </TooltipContent>
    </Tooltip>
  )
}
