import { useState } from "react"
import { CheckIcon } from "lucide-react"
import { useDocument, type AutomergeUrl } from "zerno-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { ChannelIcon } from "@/components/channel-icon"
import { EmojiText } from "@/components/emoji"
import { useIsTouch } from "@/hooks/browser"
import { useCanWrite, useChannelUrls } from "@/hooks/channels"
import { useMessageSelection } from "@/hooks/message-selection"
import { useForwardMessages } from "@/hooks/messages"
import { useIsMobile } from "@/hooks/use-mobile"
import type { ZernoChannel, ZernoMessage } from "@/service"
import { cn } from "cn"

/** Open while there is something to forward */
export function ForwardDialog({ fromUrl }: { fromUrl: AutomergeUrl }) {
  const { forwarding: messages, forward } = useMessageSelection()
  const isMobile = useIsMobile()
  const isOpen = messages.length > 0
  const onClose = () => forward([])
  const onOpenChange = (open: boolean) => !open && onClose()
  const form = (
    <ForwardForm fromUrl={fromUrl} messages={messages} onSent={onClose} />
  )

  if (isMobile) {
    return (
      <Sheet open={isOpen} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="max-h-[85dvh] gap-3 rounded-t-xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <SheetTitle>Forward to</SheetTitle>
          {form}
        </SheetContent>
      </Sheet>
    )
  }
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>Forward to</DialogTitle>
        {form}
      </DialogContent>
    </Dialog>
  )
}

// MARK: ForwardForm

interface ForwardFormProps {
  fromUrl: AutomergeUrl
  messages: ZernoMessage[]
  onSent: () => void
}

function ForwardForm({ fromUrl, messages, onSent }: ForwardFormProps) {
  const channelUrls = useChannelUrls()
  const forwardMessages = useForwardMessages()
  const isTouch = useIsTouch()
  const [query, setQuery] = useState("")
  const [comment, setComment] = useState("")
  const [pickedUrls, setPickedUrls] = useState<AutomergeUrl[]>([])

  const toggle = (channelUrl: AutomergeUrl) => {
    const otherUrls = pickedUrls.filter((url) => url !== channelUrl)
    const isPicked = otherUrls.length < pickedUrls.length
    setPickedUrls(isPicked ? otherUrls : [...pickedUrls, channelUrl])
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (pickedUrls.length === 0) return
    forwardMessages({
      messages,
      fromUrl,
      toUrls: pickedUrls,
      comment: comment.trim(),
    })
    onSent()
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-col gap-3">
      <Input
        autoFocus={!isTouch}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search channels"
        aria-label="Search channels"
        autoComplete="off"
      />
      <ScrollArea className="-mx-2 h-[min(20rem,45dvh)]">
        <div role="group" aria-label="Channels" className="grid px-2">
          {channelUrls.map((channelUrl) => (
            <ChannelOption
              key={channelUrl}
              channelUrl={channelUrl}
              query={query.trim().toLowerCase()}
              isPicked={pickedUrls.includes(channelUrl)}
              onToggle={() => toggle(channelUrl)}
            />
          ))}
        </div>
      </ScrollArea>
      <div className="flex gap-2">
        <Input
          data-emoji-codes
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Add a comment"
          aria-label="Comment"
          autoComplete="off"
        />
        <Button type="submit" disabled={pickedUrls.length === 0}>
          {pickedUrls.length > 1 ? `Send to ${pickedUrls.length}` : "Send"}
        </Button>
      </div>
    </form>
  )
}

// MARK: ChannelOption

interface ChannelOptionProps {
  channelUrl: AutomergeUrl
  query: string
  isPicked: boolean
  onToggle: () => void
}

function ChannelOption({
  channelUrl,
  query,
  isPicked,
  onToggle,
}: ChannelOptionProps) {
  const [channel] = useDocument<ZernoChannel>(channelUrl, { suspense: false })
  const canWrite = useCanWrite(channelUrl)
  if (!channel || !canWrite) return null
  if (!channel.name.toLowerCase().includes(query)) return null

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isPicked}
      onClick={onToggle}
      className="flex h-10 min-w-0 cursor-pointer items-center gap-2.5 rounded-md px-2 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent"
    >
      <ChannelIcon
        icon={channel.icon}
        className="size-4 shrink-0 text-muted-foreground"
      />
      <span className="min-w-0 flex-1 truncate">
        <EmojiText text={channel.name} />
      </span>
      <span
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded-full border border-muted-foreground/50",
          isPicked && "border-transparent bg-foreground text-background"
        )}
      >
        {isPicked && <CheckIcon className="size-3.5" />}
      </span>
    </button>
  )
}
