import { useState } from "react"
import { CheckIcon } from "lucide-react"
import { Power, useDocument, usePower, type AutomergeUrl } from "zerno-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { useAppContext } from "@/app-context"
import { ChannelIcon } from "@/components/channel-icon"
import { EmojiText } from "@/components/emoji"
import { useIsTouch } from "@/hooks/browser"
import { useChannelUrls } from "@/hooks/channels"
import { useForwardMessages } from "@/hooks/messages"
import { useIsMobile } from "@/hooks/use-mobile"
import type { ZernoChannel, ZernoMessage } from "@/service"
import { cn } from "cn"

export interface ForwardDialogProps {
  from: AutomergeUrl
  messages: ZernoMessage[]
  onClose: () => void
}

/** Open while there is something to forward */
export function ForwardDialog({ from, messages, onClose }: ForwardDialogProps) {
  const isMobile = useIsMobile()
  const isOpen = messages.length > 0
  const onOpenChange = (open: boolean) => !open && onClose()
  const form = <ForwardForm from={from} messages={messages} onSent={onClose} />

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
  from: AutomergeUrl
  messages: ZernoMessage[]
  onSent: () => void
}

function ForwardForm({ from, messages, onSent }: ForwardFormProps) {
  const channels = useChannelUrls()
  const forwardMessages = useForwardMessages()
  const isTouch = useIsTouch()
  const [query, setQuery] = useState("")
  const [comment, setComment] = useState("")
  const [picked, setPicked] = useState<AutomergeUrl[]>([])

  const toggle = (url: AutomergeUrl) => {
    if (picked.includes(url)) setPicked(picked.filter((other) => other !== url))
    else setPicked([...picked, url])
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (picked.length === 0) return
    forwardMessages({ messages, from, to: picked, comment: comment.trim() })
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
          {channels.map((url) => (
            <ChannelOption
              key={url}
              url={url}
              query={query.trim().toLowerCase()}
              isPicked={picked.includes(url)}
              onToggle={() => toggle(url)}
            />
          ))}
        </div>
      </ScrollArea>
      <div className="flex gap-2">
        <Input
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Add a comment"
          aria-label="Comment"
          autoComplete="off"
        />
        <Button type="submit" disabled={picked.length === 0}>
          {picked.length > 1 ? `Send to ${picked.length}` : "Send"}
        </Button>
      </div>
    </form>
  )
}

// MARK: ChannelOption

interface ChannelOptionProps {
  url: AutomergeUrl
  query: string
  isPicked: boolean
  onToggle: () => void
}

function ChannelOption({ url, query, isPicked, onToggle }: ChannelOptionProps) {
  const [channel] = useDocument<ZernoChannel>(url, { suspense: false })
  const { service } = useAppContext()
  const canWrite = !!usePower(url)?.atLeast(Power.edit())
  if (!channel || !canWrite) return null
  if (!service.channels.isCurrent(channel)) return null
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
