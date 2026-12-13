import React, { Fragment, useId } from "react"
import { ReplyIcon, SendHorizontalIcon, SmileIcon, XIcon } from "lucide-react"
import { flushSync } from "react-dom"
import { useNavigate } from "react-router"
import type { AutomergeUrl } from "@automerge/automerge-repo/slim"
import { toast } from "sonner"
import { Power, usePower, useDocHandle, useDocText } from "zerno-react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Skeleton } from "@/components/ui/skeleton"
import { useAppContext } from "@/app-context"
import { useChannelClock } from "@/hooks/use-channel-clock"
import { useMessageEditing } from "@/hooks/use-message-editing"
import { useIsTouch } from "@/hooks/use-touch"
import { useTyping } from "@/hooks/use-typing"
import { ContactLabel } from "@/components/identifier"
import { useMentionPicker } from "@/components/channel/mention-picker"
import { MentionLabels } from "@/components/mention"
import { EmojiPopover } from "@/components/chat/emoji-popover"
import { EmojiText } from "@/components/emoji"
import type { ZernoChannel } from "@/service"

// MARK: ChannelInputSkeleton

export function ChannelInputSkeleton() {
  return (
    <footer className="shrink-0 bg-background px-3 pt-1 pb-2 md:px-6">
      <div className="flex gap-2">
        <Skeleton className="min-h-10 w-full rounded-xl" />
      </div>
    </footer>
  )
}

// MARK: NoAccessNotice

function NoAccessNotice({ url, name }: { url: AutomergeUrl; name: string }) {
  const { service, workspace } = useAppContext()
  const navigate = useNavigate()

  const close = async () => {
    await service.workspaces.closeChannel({ workspace, channelId: url })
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
      <Button variant="outline" size="sm" onClick={close}>
        Close channel
      </Button>
    </footer>
  )
}

// MARK: ChannelInput

export interface ChannelInputProps {
  selectedChannelUrl: AutomergeUrl
}

export function ChannelInput({ selectedChannelUrl }: ChannelInputProps) {
  const { service, workspace, account } = useAppContext()
  const myPower = usePower(selectedChannelUrl)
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
    composerRef
  )
  const isTouch = useIsTouch()

  const formId = useId()
  const channel = useDocHandle<ZernoChannel>(selectedChannelUrl, {
    suspense: true,
  })
  const clock = useChannelClock(channel)
  const typers = useTyping(channel, content.trim())
  const mentionPicker = useMentionPicker(
    channel,
    content,
    setContent,
    composerRef
  )

  if (myPower === undefined) return null
  if (myPower === null) {
    return <NoAccessNotice url={selectedChannelUrl} name={channel.fullDoc().name} />
  }
  if (!myPower.atLeast(Power.edit())) {
    return (
      <footer className="shrink-0 bg-background px-3 pt-1 pb-3 text-center text-sm text-muted-foreground md:px-6">
        You can read this channel, but not write in it.
      </footer>
    )
  }

  const handleSendMessage = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!content.trim()) return

    try {
      await service.channels.sendMessage({
        channel,
        author: account,
        content: mentionPicker.toMessage(content.trim()),
        replyTo: replyToId,
        after: clock,
      })
    } catch (e) {
      const message = (e as Error).message
      toast.error("Could not send message", { description: message })
      return
    }

    service.workspaces.drafts.clear({
      workspace,
      channelUrl: selectedChannelUrl,
    })
  }

  // Goes in at the caret, which then moves past it for the next one
  const insertEmoji = (emoji: string) => {
    const textarea = composerRef.current!
    const start = textarea.selectionStart
    const next = start + emoji.length
    // Synchronous, or React writes the value later and the caret jumps to
    // the end
    flushSync(() =>
      setContent(
        content.slice(0, start) + emoji + content.slice(textarea.selectionEnd)
      )
    )
    textarea.setSelectionRange(next, next)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionPicker.onKeyDown(e)) return

    if (e.key === "Escape" && replyToId !== undefined) {
      e.preventDefault()
      stopReplying()
      return
    }

    if (e.key === "ArrowUp" && !content && lastOwnMessageIdRef.current) {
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

  return (
    <footer className="shrink-0 bg-background px-3 pt-1 pb-2 md:px-6">
      <p
        aria-live="polite"
        className="h-5 truncate text-xs text-muted-foreground"
      >
        {typers.length > 0 &&
          typers.map((id, i) => (
            <Fragment key={id}>
              {i > 0 && ", "}
              <ContactLabel id={id} />
            </Fragment>
          ))}
        {typers.length > 0 &&
          (typers.length > 1 ? " are typing..." : " is typing...")}
      </p>
      <form
        id={formId}
        onSubmit={handleSendMessage}
        className="relative flex gap-2"
      >
        <div className="absolute inset-x-0 bottom-full mb-1 grid gap-1">
          {mentionPicker.list}
          {replyingTo !== undefined && (
            <div className="flex min-w-0 items-center gap-2 rounded-lg border bg-popover px-3 py-1.5 text-xs text-muted-foreground">
              <ReplyIcon className="size-3.5 shrink-0" />
              {replyingTo ? (
                <>
                  <span className="shrink-0">
                    Replying to{" "}
                    <span className="font-medium text-foreground">
                      <ContactLabel id={replyingTo.author} />
                    </span>
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    <MentionLabels content={replyingTo.content.val} />
                  </span>
                </>
              ) : (
                <span className="min-w-0 flex-1 truncate">
                  Replying to an older message
                </span>
              )}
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
        </div>
        <Textarea
          ref={composerRef}
          value={content}
          onChange={(e) => {
            setContent(e.target.value)
            mentionPicker.trackCaret(e)
          }}
          onSelect={mentionPicker.trackCaret}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder="Message"
          data-tour="message-input"
          className="scrollbar-none max-h-40 min-h-10 resize-none overflow-y-auto rounded-xl bg-muted/50 py-2 pr-20 pl-3 text-base focus-visible:ring-1 focus-visible:ring-offset-0"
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
                className="absolute right-10 bottom-1 text-muted-foreground hover:text-foreground"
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
          variant="ghost"
          size="icon"
          aria-label="Send"
          disabled={!content.trim()}
          // Keeps focus (and the on-screen keyboard) in the textarea
          onPointerDown={(e) => e.preventDefault()}
          className="absolute right-1 bottom-1 text-muted-foreground hover:text-foreground"
        >
          <SendHorizontalIcon />
        </Button>
      </form>
    </footer>
  )
}
