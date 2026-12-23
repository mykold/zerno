import { useDeferredValue, useMemo, useState } from "react"
import { useSearchParams } from "react-router"
import { SearchIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { ScrollArea } from "@/components/ui/scroll-area"
import { AccountName } from "@/components/account-name"
import { AccountAvatar } from "@/components/account-avatar"
import { ForwardedName } from "@/components/chat/forwarded-from"
import { useMessagePages } from "@/hooks/messages"
import { EmojiText } from "@/components/emoji"
import { labelMentions } from "@/components/mention"
import { useNames } from "@/hooks/accounts"
import {
  isPhoto,
  messageText,
  type ChannelContent,
  type ZernoMessage,
} from "@/service"
import { formatTimestamp } from "@/utilities"

const MAX_RESULTS = 50

const KINDS = ["Links", "Photos", "Files"] as const
type Kind = (typeof KINDS)[number]

function hasKind({ content, files = [] }: ZernoMessage, kind: Kind): boolean {
  if (kind === "Links") return /https?:\/\//.test(content.val)
  if (kind === "Photos") return files.some(isPhoto)
  return files.some((file) => !isPhoto(file))
}

/** Finds messages in the channel, picking one jumps to it via `?message=` */
export function ChannelSearch({ content }: { content: ChannelContent }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [kind, setKind] = useState<Kind>()
  const deferredQuery = useDeferredValue(query.trim().toLowerCase())
  const [, setSearchParams] = useSearchParams()
  const nameOf = useNames()

  const { messages, hasOlder, loadOlder } = useMessagePages(content)

  const results = useMemo(() => {
    if (!deferredQuery && !kind) return []
    // ponytail: scans every message per keystroke, index if channels get big
    const results = []
    for (let i = messages.length - 1; i >= 0; i--) {
      if (kind && !hasKind(messages[i], kind)) continue
      const text = labelMentions(messageText(messages[i]), nameOf)
      if (!text.toLowerCase().includes(deferredQuery)) continue
      results.push({ message: messages[i], text })
      if (results.length === MAX_RESULTS) break
    }
    return results
  }, [messages, nameOf, deferredQuery, kind])

  const pick = (id: string) => {
    setSearchParams((params) => {
      params.set("message", id)
      return params
    })
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Search messages"
          data-tour="search"
          className="text-muted-foreground"
        >
          <SearchIcon />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="grid w-96 max-w-(--radix-popover-content-available-width) gap-1 p-1"
      >
        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) pick(results[0].message.id)
          }}
          placeholder="Search messages"
          aria-label="Search messages"
          autoComplete="off"
          className="border-none font-normal shadow-none focus-visible:ring-0"
        />
        <ToggleGroup
          type="single"
          size="sm"
          value={kind ?? ""}
          onValueChange={(value) => setKind((value as Kind) || undefined)}
          aria-label="Show only"
          className="px-1 pb-1"
        >
          {KINDS.map((kind) => (
            <ToggleGroupItem
              key={kind}
              value={kind}
              className="font-normal text-muted-foreground"
            >
              {kind}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {(deferredQuery || kind) && (
          <ScrollArea className="max-h-80 border-t pt-1">
            {results.length === 0 ? (
              <p className="px-2 py-6 text-center text-sm font-normal text-muted-foreground">
                No messages found
              </p>
            ) : (
              results.map(({ message, text }) => {
                const { date, time } = formatTimestamp(message.createdAt)
                return (
                  <button
                    key={message.id}
                    type="button"
                    onClick={() => pick(message.id)}
                    className="flex w-full cursor-pointer gap-2 rounded-md px-2 py-1.5 text-start font-normal hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                  >
                    <AccountAvatar id={message.author} className="size-6" />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="flex items-baseline gap-2 text-xs">
                        <span className="truncate font-medium">
                          <AccountName id={message.author} />
                        </span>
                        {message.forwarded && (
                          <ForwardedName forwarded={message.forwarded} />
                        )}
                        <span className="shrink-0 text-muted-foreground">
                          {date ? `${date}, ${time}` : time}
                        </span>
                      </span>
                      <span className="line-clamp-2 text-sm break-all">
                        <Highlight text={text} query={deferredQuery} />
                      </span>
                    </span>
                  </button>
                )
              })
            )}
            {hasOlder && (
              <Button
                variant="ghost"
                size="sm"
                onClick={loadOlder}
                className="w-full font-normal text-muted-foreground"
              >
                Search older messages
              </Button>
            )}
          </ScrollArea>
        )}
      </PopoverContent>
    </Popover>
  )
}

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return <EmojiText text={text} />
  const start = text.toLowerCase().indexOf(query)
  if (start < 0) return <EmojiText text={text} />
  const end = start + query.length
  return (
    <>
      <EmojiText text={text.slice(0, start)} />
      <mark className="rounded-sm bg-amber-400/40 text-inherit">
        <EmojiText text={text.slice(start, end)} />
      </mark>
      <EmojiText text={text.slice(end)} />
    </>
  )
}
