import { useMemo, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { SearchIcon } from "lucide-react"

import { MessageResult } from "@/components/message-result"
import { ShortcutKeys } from "@/components/shortcut-keys"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useShortcut } from "@/hooks/browser"
import { useOpenMessage } from "@/hooks/navigation"
import {
  MESSAGE_KINDS,
  useMessageSearch,
  type MessageKind,
} from "@/hooks/search"

/** Finds messages in the channel, picking one goes to it */
export function ChannelSearch({ channelUrl }: { channelUrl: AutomergeUrl }) {
  const [open, setOpen] = useState(false)
  useShortcut("searchChannel", () => setOpen(true))

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        {/* Not on focus, which comes back here once the search is closed */}
        <TooltipTrigger asChild onFocus={(e) => e.preventDefault()}>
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
        </TooltipTrigger>
        <TooltipContent side="bottom">
          Search messages
          <ShortcutKeys name="searchChannel" />
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        align="end"
        className="w-96 max-w-(--radix-popover-content-available-width) p-0 font-normal"
      >
        <SearchForm channelUrl={channelUrl} onPick={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  )
}

interface SearchFormProps {
  channelUrl: AutomergeUrl
  onPick: () => void
}

function SearchForm({ channelUrl, onPick }: SearchFormProps) {
  const [text, setText] = useState("")
  const [kind, setKind] = useState<MessageKind>()
  const query = text.trim().toLowerCase()
  const openMessage = useOpenMessage()
  const channelUrls = useMemo(() => [channelUrl], [channelUrl])
  const search = useMessageSearch({ channelUrls, query, kind })

  return (
    <Command shouldFilter={false} label="Search messages">
      <CommandInput
        autoFocus
        value={text}
        onValueChange={setText}
        placeholder="Search messages"
      />
      <ToggleGroup
        type="single"
        size="sm"
        value={kind ?? ""}
        onValueChange={(value) =>
          setKind(MESSAGE_KINDS.find((kind) => kind === value))
        }
        aria-label="Show only"
        className="px-2 pb-2"
      >
        {MESSAGE_KINDS.map((kind) => (
          <ToggleGroupItem
            key={kind}
            value={kind}
            className="font-normal text-muted-foreground"
          >
            {kind}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {(query || kind) && (
        <CommandList className="max-h-80 border-t">
          {search.isDone && search.results.length === 0 && (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              No messages found
            </p>
          )}
          {search.results.length > 0 && (
            <CommandGroup>
              {search.results.map(({ message }) => (
                <CommandItem
                  key={message.id}
                  value={message.id}
                  onSelect={() => {
                    openMessage(message.id)
                    onPick()
                  }}
                >
                  <MessageResult message={message} query={query} />
                </CommandItem>
              ))}
              {search.isFull && (
                <CommandItem
                  value="more"
                  onSelect={search.showMore}
                  className="justify-center text-muted-foreground"
                >
                  Show more
                </CommandItem>
              )}
            </CommandGroup>
          )}
        </CommandList>
      )}
    </Command>
  )
}
