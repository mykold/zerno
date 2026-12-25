import React, { useEffect, useId, useRef, useState } from "react"
import { ReplyIcon, SendHorizontalIcon, SmileIcon, XIcon } from "lucide-react"
import { useNavigate, useSearchParams } from "react-router"
import type { AutomergeUrl } from "@automerge/automerge-repo/slim"
import { toast } from "sonner"
import {
  Power,
  useDocHandle,
  useDocSelector,
  useDocText,
  useGroupMembers,
} from "zerno-react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Skeleton } from "@/components/ui/skeleton"
import { useAppContext } from "@/app-context"
import { useCanWrite, useChannelPower, useSavedUrl } from "@/hooks/channels"
import { useChannelClock } from "@/hooks/messages"
import { useMessageEditing } from "@/hooks/message-editing"
import { useIsTouch } from "@/hooks/browser"
import { useNotesView } from "@/hooks/navigation"
import { useTyping } from "@/hooks/presence"
import { TypingDots } from "@/components/typing-dots"
import { useDroppedFiles, useUnsentFiles } from "@/hooks/files"
import { useNames } from "@/hooks/accounts"
import { AccountName } from "@/components/account-name"
import { AddMenu } from "@/components/channel/add-menu"
import { NewPollDialog } from "@/components/channel/new-poll-dialog"
import { UnsentFiles } from "@/components/channel/unsent-files"
import { useEmojiCodePicker } from "@/components/channel/emoji-code-picker"
import { useMentionPicker } from "@/components/channel/mention-picker"
import { setText } from "@/components/channel/suggestion-picker"
import { MentionLabels } from "@/components/mention"
import { EmojiPopover } from "@/components/chat/emoji-popover"
import { EmojiText } from "@/components/emoji"
import { channelLink } from "@/lib/channel-link"
import { saveFiles } from "@/lib/save-files"
import {
  DRAFT_PAUSE_MS,
  messageText,
  newBoard,
  type ZernoBoard,
  type ZernoChannel,
  type ZernoPoll,
} from "@/service"

const FOOTER =
  "shrink-0 bg-background px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6"

// MARK: ChannelInputSkeleton

export function ChannelInputSkeleton() {
  return (
    <footer className={FOOTER}>
      <div className="h-5" />
      <Skeleton className="h-10 w-full rounded-2xl" />
    </footer>
  )
}

// MARK: NoAccessNotice

function NoAccessNotice({ url, name }: { url: AutomergeUrl; name: string }) {
  const { service, workspace } = useAppContext()
  const navigate = useNavigate()

  const close = async () => {
    await service.channelList.close({ workspace, channelUrl: url })
    navigate("/")
  }

  return (
    <footer className="flex shrink-0 flex-col items-center gap-2 bg-background px-3 pt-1 pb-3 text-center text-sm md:px-6">
      <p>
        You no longer have access to{" "}
        <span className="font-medium">
          #<EmojiText text={name} />
        </span>
        .
      </p>
      <p className="text-muted-foreground">
        You see the messages loaded now until you reload. New ones no longer
        reach you.
      </p>
      <Button variant="destructive" size="sm" onClick={close}>
        <XIcon />
        Close
      </Button>
    </footer>
  )
}

// MARK: UpgradeNotice

// TODO(old-channels)
/** For a channel of an older version: only an admin can upgrade it */
function UpgradeNotice({ group }: { group: string }) {
  const { account } = useAppContext()
  const me = useGroupMembers(group).find((member) => member.id === account)
  const isAdmin = me?.power.atLeast(Power.admin())
  return (
    <footer className="shrink-0 bg-background px-3 pt-1 pb-3 text-center text-sm text-muted-foreground md:px-6">
      {isAdmin
        ? "Upgrading this channel. You can write in it in a moment."
        : "An admin has to open Zerno once to upgrade this channel. Until then you can only read it."}
    </footer>
  )
}

// MARK: ChannelInput

export interface ChannelInputProps {
  selectedChannelUrl: AutomergeUrl
}

export function ChannelInput({ selectedChannelUrl }: ChannelInputProps) {
  const { service, workspace, account } = useAppContext()
  const myPower = useChannelPower(selectedChannelUrl)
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
    ["drafts", selectedChannelUrl, "content"],
    composerRef,
    { pause: DRAFT_PAUSE_MS }
  )
  const isTouch = useIsTouch()
  const [, setSearchParams] = useSearchParams()
  useTypeAnywhere(composerRef, !isTouch)

  const formId = useId()
  const channel = useDocHandle<ZernoChannel>(selectedChannelUrl, {
    suspense: true,
  })
  const clock = useChannelClock(selectedChannelUrl)
  // Messages may arrive while files are being sent
  const clockRef = useRef(clock)
  useEffect(() => {
    clockRef.current = clock
  })
  const typers = useTyping(channel, content.trim())
  const channelName = useDocSelector(channel, (d) => d.name)
  const isSaved = useSavedUrl() === selectedChannelUrl
  const nameOf = useNames()
  const mentionPicker = useMentionPicker(
    channel,
    content,
    setContent,
    composerRef
  )

  const emojiPicker = useEmojiCodePicker(content, setContent, composerRef)

  const canWrite = useCanWrite(selectedChannelUrl)
  const unsent = useUnsentFiles(selectedChannelUrl)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const addFiles = (files: File[]) => {
    if (!canWrite) return
    composerRef.current?.focus()
    unsent.add(files)
  }
  const isDragging = useDroppedFiles(addFiles)
  const notesView = useNotesView()
  const [isNewPollOpen, setIsNewPollOpen] = useState(false)

  if (myPower === undefined) return null
  if (myPower === null) {
    return (
      <NoAccessNotice url={selectedChannelUrl} name={channel.fullDoc().name} />
    )
  }
  if (!canWrite && myPower.atLeast(Power.edit())) {
    return <UpgradeNotice group={channel.fullDoc().group} />
  }
  if (!canWrite) {
    return (
      <footer className="shrink-0 bg-background px-3 pt-1 pb-3 text-center text-sm text-muted-foreground md:px-6">
        You can read this channel, but not write in it.
      </footer>
    )
  }

  const canSend =
    unsent.preparingCount === 0 && (!!content.trim() || unsent.files.length > 0)

  const handleSendMessage = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!canSend) return

    // Cleared before sending, which takes a moment: the next message may
    // already be typed by the time it is sent
    const message = mentionPicker.toMessage(content.trim())
    const args = { workspace, channelUrl: selectedChannelUrl }
    const files = unsent.files
    service.drafts.clear(args)
    setContent("")
    unsent.clear()
    try {
      await service.messages.send({
        channel,
        author: account,
        content: message,
        replyTo: replyToId,
        files: await saveFiles(service, channel, account, files),
        after: clockRef.current,
      })
    } catch (e) {
      setContent(content)
      unsent.restore(files)
      service.drafts.reply({ ...args, replyTo: replyToId })
      toast.error("Could not send message", {
        description: (e as Error).message,
      })
    }
  }

  const createNote = async (board?: ZernoBoard) => {
    try {
      const note = await service.notes.create({
        channel,
        author: account,
        note: board,
      })
      await service.messages.send({
        channel,
        author: account,
        content: channelLink({ channel: channel.url, note }),
        after: clockRef.current,
      })
      notesView.open(note)
    } catch (e) {
      toast.error(`Could not create a ${board ? "board" : "note"}`, {
        description: (e as Error).message,
      })
    }
  }

  const sendPoll = async (question: string, poll: ZernoPoll) => {
    try {
      await service.messages.send({
        channel,
        author: account,
        content: question,
        poll,
        after: clockRef.current,
      })
    } catch (e) {
      toast.error("Could not send the poll", {
        description: (e as Error).message,
      })
      return false
    }
    return true
  }

  // Goes in at the caret, which then moves past it for the next one
  const insertEmoji = (emoji: string) => {
    const textarea = composerRef.current!
    const start = textarea.selectionStart
    setText(
      composerRef,
      setContent,
      content.slice(0, start) + emoji + content.slice(textarea.selectionEnd),
      start + emoji.length
    )
  }

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const { value, selectionStart: caret } = e.target
    setContent(value)
    // Typed, not deleted back to it
    if (value.length > content.length) {
      const before = emojiPicker.complete(value.slice(0, caret))
      if (before !== undefined) {
        setText(
          composerRef,
          setContent,
          before + value.slice(caret),
          before.length
        )
      }
    }
    mentionPicker.trackCaret(e)
    emojiPicker.trackCaret(e)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionPicker.onKeyDown(e) || emojiPicker.onKeyDown(e)) return

    if (e.key === "Escape" && replyToId !== undefined) {
      e.preventDefault()
      stopReplying()
      return
    }

    if (
      e.key === "ArrowUp" &&
      !e.shiftKey &&
      !content &&
      lastOwnMessageIdRef.current
    ) {
      e.preventDefault()
      startEditing(lastOwnMessageIdRef.current)
      return
    }

    if (
      isTouch ||
      e.key !== "Enter" ||
      e.shiftKey ||
      e.nativeEvent.isComposing
    ) {
      return
    }

    e.preventDefault()

    const form = document.getElementById(formId) as HTMLFormElement
    if (!form) throw new Error("Form not found")

    form.requestSubmit()
  }

  let placeholder = `Message #${channelName}`
  if (isSaved) placeholder = "Write to yourself"
  if (replyingTo) {
    placeholder = `Reply to ${nameOf(replyingTo.author)}`
  }

  return (
    <footer className={FOOTER}>
      {isDragging && (
        <div className="pointer-events-none absolute inset-2 z-40 grid animate-in place-items-center rounded-2xl border-2 border-dashed border-ring bg-background/85 text-sm font-medium duration-100 fade-in">
          <span>
            Drop files to add them to #<EmojiText text={channelName} />
          </span>
        </div>
      )}
      <div className="flex h-5 items-center gap-3 text-xs text-muted-foreground">
        <p
          aria-live="polite"
          className="flex min-w-0 flex-1 items-center gap-1.5"
        >
          {typers.length > 0 && (
            <>
              <TypingDots />
              <span className="min-w-0 truncate">
                <Typers ids={typers} />
              </span>
            </>
          )}
        </p>
        {!isTouch && content.trim() && (
          <span className="flex shrink-0 items-center gap-1 max-sm:hidden">
            <KbdGroup>
              <Kbd className="h-4">Shift</Kbd>
              <Kbd className="h-4">Enter</Kbd>
            </KbdGroup>
            new line
          </span>
        )}
      </div>
      <form id={formId} onSubmit={handleSendMessage} className="relative">
        <div className="absolute inset-x-0 bottom-full mb-1">
          {mentionPicker.list || emojiPicker.list}
        </div>
        <div className="rounded-2xl border bg-muted/40 transition-[border-color,box-shadow] focus-within:border-ring/60 focus-within:ring-3 focus-within:ring-ring/15">
          {replyingTo !== undefined && (
            <div className="mx-1 mt-1 flex min-w-0 items-center gap-2 rounded-xl bg-background/60 py-1 pr-1 pl-2 text-xs text-muted-foreground">
              <span className="h-4 w-0.5 shrink-0 rounded-full bg-primary/60" />
              <button
                type="button"
                aria-label="Show the message you reply to"
                onClick={() =>
                  setSearchParams((params) => {
                    params.set("message", replyToId!)
                    return params
                  })
                }
                className="flex min-w-0 flex-1 items-center gap-2 rounded-sm text-left outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <ReplyIcon className="size-3.5 shrink-0" />
                {replyingTo ? (
                  <>
                    <span className="shrink-0 font-medium text-foreground">
                      <AccountName id={replyingTo.author} />
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      <MentionLabels content={messageText(replyingTo)} />
                    </span>
                  </>
                ) : (
                  <span className="min-w-0 flex-1 truncate">
                    An older message
                  </span>
                )}
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Cancel reply"
                onClick={stopReplying}
              >
                <XIcon />
              </Button>
            </div>
          )}
          <UnsentFiles
            files={unsent.files}
            preparingCount={unsent.preparingCount}
            onRemove={unsent.remove}
          />
          <div className="flex items-end gap-0.5 p-1">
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
            />
            <Textarea
              ref={composerRef}
              value={content}
              onChange={handleChange}
              onSelect={(e) => {
                mentionPicker.trackCaret(e)
                emojiPicker.trackCaret(e)
              }}
              onKeyDown={handleKeyDown}
              rows={1}
              aria-label="Message"
              placeholder={placeholder}
              data-tour="message-input"
              className="scrollbar-none max-h-40 min-h-8 flex-1 resize-none overflow-y-auto rounded-none border-0 bg-transparent px-2 py-1 text-base shadow-none focus-visible:ring-0 md:py-1.5 dark:bg-transparent"
              autoComplete="off"
            />
            <Tooltip>
              <EmojiPopover
                onPick={insertEmoji}
                closeOnPick={false}
                onCloseAutoFocus={(e) => {
                  e.preventDefault()
                  composerRef.current?.focus()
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
          </div>
        </div>
      </form>
      <NewPollDialog
        open={isNewPollOpen}
        setOpen={setIsNewPollOpen}
        onSend={sendPoll}
      />
    </footer>
  )
}

// MARK: Typers

const Name = ({ id }: { id: string }) => (
  <span className="font-medium text-foreground">
    <AccountName id={id} />
  </span>
)

function Typers({ ids }: { ids: string[] }) {
  if (ids.length > 2) return <>{ids.length} people are typing</>
  if (ids.length === 2) {
    return (
      <>
        <Name id={ids[0]} /> and <Name id={ids[1]} /> are typing
      </>
    )
  }
  return (
    <>
      <Name id={ids[0]} /> is typing
    </>
  )
}

// MARK: useTypeAnywhere

// A printable key pressed outside any field starts a message
function useTypeAnywhere(
  composerRef: React.RefObject<HTMLTextAreaElement | null>,
  enabled: boolean
) {
  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (e: KeyboardEvent) => {
      const composer = composerRef.current
      if (!composer || e.defaultPrevented || e.isComposing) return
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return
      // Space presses the focused button
      if (e.key === " ") return
      const target = e.target as HTMLElement
      if (target.closest("input, textarea, select, [contenteditable]")) return
      if (document.querySelector("[role=dialog], [role=menu]")) return
      // The key's input goes to the field focused during keydown
      composer.focus()
      const end = composer.value.length
      composer.setSelectionRange(end, end)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [composerRef, enabled])
}
