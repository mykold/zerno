import type { AutomergeUrl } from "@automerge/automerge-repo"
import { useState } from "react"
import { ReplyIcon } from "lucide-react"
import { cn } from "cn"

import { MentionMarkdown } from "@/components/mention"
import { NoteCard } from "@/components/notes/note-card"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import type { Swipe } from "@/hooks/browser"
import type { Votes } from "@/hooks/polls"
import { sharedNote } from "@/lib/channel-link"
import { isSticker, type ZernoFile, type ZernoMessage } from "@/service"
import { formatTimestamp } from "@/utilities"
import { MessageActionButtons, type MessageAction } from "./actions"
import { useChat } from "./chat-provider"
import { Files } from "./files"
import { ForwardedAuthor, ForwardedSource } from "./forwarded-from"
import { Poll } from "./poll"
import { ReactionPicker } from "./reactions"

// TODO: Make this configurable
const MESSAGE_PREVIEW_LENGTH = 2000

// MARK: MessageExpandableContent

interface MessageExpandableContentProps {
  content: string
}

function MessageExpandableContent({ content }: MessageExpandableContentProps) {
  const [isExpanded, setIsExpanded] = useState(false)

  if (isExpanded || content.length <= MESSAGE_PREVIEW_LENGTH) {
    return <MentionMarkdown content={content} />
  }

  return (
    <>
      <div className="relative max-h-64 overflow-hidden">
        <MentionMarkdown content={content.slice(0, MESSAGE_PREVIEW_LENGTH)} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-linear-to-t from-bubble to-transparent" />
      </div>
      <Button
        variant="link"
        size="sm"
        className="h-auto p-0 text-muted-foreground"
        onClick={() => setIsExpanded(true)}
      >
        Show all
      </Button>
    </>
  )
}

// MARK: MessageBubble

export interface MessageBubbleProps {
  message: ZernoMessage
  /** The list it is in, when it is yours */
  ownListUrl: AutomergeUrl | undefined
  votes: Votes | undefined
  actions: MessageAction[]
  /** How far the message is swiped to answer it */
  swipe: Swipe | undefined
  isAuthorLead: boolean
  isRunTail: boolean
}

/** What was written */
export function MessageBubble({
  message,
  ownListUrl,
  votes,
  actions,
  swipe,
  isAuthorLead,
  isRunTail,
}: MessageBubbleProps) {
  const { canWrite } = useChat()
  const note = sharedNote(message.content.val)
  const isStickerOnly =
    !message.content.val && !!message.files?.every(isSticker)
  let files = message.files ?? []
  let stickersAbove: ZernoFile[] = []
  // What was forwarded stays together
  if (!isStickerOnly && !message.forwarded) {
    stickersAbove = files.filter(isSticker)
    files = files.filter((file) => !isSticker(file))
  }
  // A long caption wraps under the files, but a sticker is too narrow for it
  const isAsWideAsFiles =
    isStickerOnly || files.some((file) => !isSticker(file))

  return (
    <Bubble
      variant={isStickerOnly ? "ghost" : "chat"}
      className="max-w-[min(80%,40rem)] data-[variant=ghost]:max-w-[min(80%,40rem)]"
    >
      {!isAuthorLead && (
        <span
          className={cn(
            "absolute top-0 right-full mt-1.5 mr-2 text-xs whitespace-nowrap text-muted-foreground opacity-0 transition-opacity duration-100 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:right-auto pointer-coarse:left-full pointer-coarse:mr-0 pointer-coarse:ml-2",
            isRunTail && !swipe && "pointer-coarse:opacity-100"
          )}
        >
          {formatTimestamp(message.createdAt).time}
        </span>
      )}
      {stickersAbove.length > 0 && <Files files={stickersAbove} />}
      <BubbleContent
        className={cn(
          "rounded-(--bubble-radius) border-0 p-0",
          // An outline sets it apart from the words of who forwarded it
          message.forwarded &&
            "ring-1 ring-border [--bubble-x:0.625rem] ring-inset",
          message.forwarded && isStickerOnly && "rounded-2xl!"
        )}
      >
        {message.forwarded && (
          <div
            className={cn(
              "px-2.5 pt-1.5",
              message.files && "pb-1.5",
              isAsWideAsFiles && "w-0 min-w-full"
            )}
          >
            <ForwardedAuthor forwarded={message.forwarded} />
          </div>
        )}
        {files.length > 0 && <Files files={files} ownListUrl={ownListUrl} />}
        {(message.content.val || message.editedAt) && (
          <div
            className={cn(
              "border border-transparent px-(--bubble-x) py-[calc(0.25rem*var(--chat-spacing))]",
              isAsWideAsFiles && "w-0 min-w-full"
            )}
          >
            {note ? (
              <NoteCard link={note} />
            ) : (
              <MessageExpandableContent content={message.content.val} />
            )}
            {message.poll && (
              <Poll message={message} poll={message.poll} votes={votes} />
            )}
            {message.editedAt && (
              <span className="text-xs text-muted-foreground"> (edited)</span>
            )}
          </div>
        )}
        {message.forwarded && (
          <div
            className={cn(
              "px-2.5 pb-1.5",
              isAsWideAsFiles && "w-0 min-w-full",
              message.files && !message.content.val && "pt-1.5"
            )}
          >
            <ForwardedSource forwarded={message.forwarded} />
          </div>
        )}
      </BubbleContent>
      {swipe && (
        <span
          className={cn(
            "absolute top-1/2 left-full z-10 ml-2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-secondary text-muted-foreground",
            swipe === "reached" && "bg-primary text-primary-foreground"
          )}
        >
          <ReplyIcon className="size-4" />
        </span>
      )}
      <MessageActionButtons actions={actions}>
        {canWrite && <ReactionPicker message={message} />}
      </MessageActionButtons>
    </Bubble>
  )
}
