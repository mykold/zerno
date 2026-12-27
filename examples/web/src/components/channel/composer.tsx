import React, { useRef, useState } from "react"
import { SendHorizontalIcon, SmileIcon } from "lucide-react"
import { toast } from "sonner"
import { cn } from "cn"
import { useDocSelector, useDocText, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { AddMenu } from "@/components/channel/add-menu"
import { useEmojiCodePicker } from "@/components/channel/emoji-code-picker"
import { useMentionPicker } from "@/components/channel/mention-picker"
import { NewPollDialog } from "@/components/channel/new-poll-dialog"
import { ReplyPreview } from "@/components/channel/reply-preview"
import { setText } from "@/components/channel/suggestion-picker"
import { TypingLine } from "@/components/channel/typing-line"
import { RecordButton, RecordingBar } from "@/components/channel/recording"
import { UnsentFiles } from "@/components/channel/unsent-files"
import { EventDialog, type EventDraft } from "@/components/events/event-dialog"
import { EmojiPopover } from "@/components/chat/emoji-popover"
import { EmojiText } from "@/components/emoji"
import { Button } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useNames } from "@/hooks/accounts"
import { useIsTouch, useTypeAnywhere } from "@/hooks/browser"
import { UNDO_MS, useSavedUrl } from "@/hooks/channels"
import { useDroppedFiles, useUnsentFiles } from "@/hooks/files"
import { useMessageEditing } from "@/hooks/message-editing"
import { useSend } from "@/hooks/messages"
import { useNotesView, useOpenMessage } from "@/hooks/navigation"
import { useTyping } from "@/hooks/presence"
import { useVoiceRecorder } from "@/hooks/voice"
import { useAddVoiceTexts } from "@/hooks/voice-text"
import { channelLink } from "@/lib/channel-link"
import { createEvent } from "@/lib/create-event"
import { saveFiles } from "@/lib/save-files"
import { canRecord } from "@/lib/voice-recorder"
import {
  DRAFT_PAUSE_MS,
  newBoard,
  type ZernoBoard,
  type ZernoChannel,
  type ZernoPoll,
} from "@/service"

const FOOTER =
  "shrink-0 bg-background px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6"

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
  const emojiPicker = useEmojiCodePicker(content, setContent, composerRef)

  const unsent = useUnsentFiles(channel.url)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const addFiles = (files: File[]) => {
    composerRef.current?.focus()
    unsent.add(files)
  }
  const isDragging = useDroppedFiles(addFiles)
  const [isNewPollOpen, setIsNewPollOpen] = useState(false)
  const [isNewEventOpen, setIsNewEventOpen] = useState(false)

  const isEmpty = !content.trim() && unsent.files.length === 0
  const canSend = !isEmpty && unsent.preparingCount === 0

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
    const files = unsent.files
    service.drafts.clear(draft)
    setContent("")
    unsent.clear()
    try {
      const listUrl = await send({
        content: message,
        replyTo: replyToId,
        files: await saveFiles(service, channel, account, files),
      })
      addVoiceTexts(listUrl, files)
    } catch (e) {
      setContent(content)
      unsent.restore(files)
      service.drafts.reply({ ...draft, replyTo: replyToId })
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
    toast("Deleted the recording", {
      duration: UNDO_MS,
      action: { label: "Undo", onClick: () => unsent.restore([voice]) },
    })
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

  const trackCaret = (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    mentionPicker.trackCaret(e)
    emojiPicker.trackCaret(e)
  }

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const { value, selectionStart: caret } = e.target
    setContent(value)
    // Typed, not deleted back to it
    if (value.length > content.length) {
      const before = emojiPicker.complete(value.slice(0, caret))
      if (before !== undefined) {
        const after = value.slice(caret)
        setText(composerRef, setContent, before + after, before.length)
      }
    }
    trackCaret(e)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionPicker.onKeyDown(e) || emojiPicker.onKeyDown(e)) return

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
    e.currentTarget.form!.requestSubmit()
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
          {mentionPicker.list || emojiPicker.list}
        </div>
        <div className="rounded-2xl border bg-muted/40 transition-[border-color,box-shadow] focus-within:border-ring/60 focus-within:ring-3 focus-within:ring-ring/15">
          {replyingTo !== undefined && (
            <ReplyPreview
              message={replyingTo}
              onShow={() => openMessage(replyToId!)}
              onCancel={stopReplying}
            />
          )}
          <UnsentFiles
            files={unsent.files}
            preparingCount={unsent.preparingCount}
            checkedId={checkedId}
            onChange={unsent.change}
            onRemove={unsent.remove}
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
            <Textarea
              ref={composerRef}
              value={content}
              onChange={handleChange}
              onSelect={trackCaret}
              onKeyDown={handleKeyDown}
              rows={1}
              aria-label="Message"
              placeholder={placeholder}
              data-tour="message-input"
              className="scrollbar-none max-h-40 min-h-8 flex-1 resize-none overflow-y-auto rounded-none border-0 bg-transparent px-2 py-1 text-base shadow-none focus-visible:ring-0 md:py-1.5 dark:bg-transparent"
              autoComplete="off"
            />
            <EmojiButton
              onPick={insertEmoji}
              onClose={() => composerRef.current?.focus()}
            />
            {canRecord && isEmpty && unsent.preparingCount === 0 ? (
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
  onClose: () => void
}

function EmojiButton({ onPick, onClose }: EmojiButtonProps) {
  return (
    <Tooltip>
      <EmojiPopover
        onPick={onPick}
        closeOnPick={false}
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
