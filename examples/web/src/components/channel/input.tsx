import React, { Fragment, useId, useState } from "react"
import { ReplyIcon, SendHorizontalIcon, XIcon } from "lucide-react"
import type { AutomergeUrl } from "@automerge/automerge-repo/slim"
import { toast } from "sonner"
import { Power, usePower, useDocHandle } from "zerno-react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Skeleton } from "@/components/ui/skeleton"
import { useAppContext } from "@/app-context"
import { useMessageEditing } from "@/hooks/use-message-editing"
import { useIsTouch } from "@/hooks/use-touch"
import { useTyping } from "@/hooks/use-typing"
import { ContactLabel } from "@/components/identifier"
import { useMentionPicker } from "@/components/channel/mention-picker"
import { MentionLabels } from "@/components/mention"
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

// MARK: ChannelInput

export interface ChannelInputProps {
  selectedChannelUrl: AutomergeUrl
}

export function ChannelInput({ selectedChannelUrl }: ChannelInputProps) {
  const { service } = useAppContext()
  const [content, setContent] = useState("")
  const myPower = usePower(selectedChannelUrl)
  const {
    startEditing,
    replyingTo,
    stopReplying,
    composerRef,
    lastOwnMessageIdRef,
  } = useMessageEditing()
  const isTouch = useIsTouch()

  const formId = useId()
  const channel = useDocHandle<ZernoChannel>(selectedChannelUrl, {
    suspense: true,
  })
  const typers = useTyping(channel, content.trim())
  const mentionPicker = useMentionPicker(
    channel,
    content,
    setContent,
    composerRef
  )

  if (!myPower?.atLeast(Power.edit())) return null

  const handleSendMessage = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!content.trim()) return

    try {
      await service.channels.sendMessage({
        channel,
        content: mentionPicker.toMessage(content.trim()),
        replyTo: replyingTo?.id,
      })
    } catch (e) {
      const message = (e as Error).message
      toast.error("Could not send message", { description: message })
      return
    }

    setContent("")
    mentionPicker.clear()
    stopReplying()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionPicker.onKeyDown(e)) return

    if (e.key === "Escape" && replyingTo) {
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
          {replyingTo && (
            <div className="flex items-center gap-2 rounded-lg border bg-popover px-3 py-1.5 text-xs text-muted-foreground">
              <ReplyIcon className="size-3.5 shrink-0" />
              <span className="shrink-0">
                Replying to{" "}
                <span className="font-medium text-foreground">
                  <ContactLabel id={replyingTo.author} />
                </span>
              </span>
              <span className="min-w-0 flex-1 truncate">
                <MentionLabels content={replyingTo.content.val} />
              </span>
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
          className="scrollbar-none max-h-40 min-h-10 resize-none overflow-y-auto rounded-xl bg-muted/50 py-2 pr-12 pl-3 text-base focus-visible:ring-1 focus-visible:ring-offset-0"
          autoComplete="off"
        />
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
