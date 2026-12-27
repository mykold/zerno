import { useMemo, useState } from "react"
import { useNavigate } from "react-router"
import { Link2Icon, SquarePenIcon } from "lucide-react"
import { toast } from "sonner"
import type { AutomergeUrl } from "zerno-core"

import { useAppContext } from "@/app-context"
import { AccountAvatar } from "@/components/account-avatar"
import { ProfileContent } from "@/components/account-name"
import { ChannelIcon } from "@/components/channel-icon"
import { EmojiText } from "@/components/emoji"
import { Highlight, MessageResult } from "@/components/message-result"
import { NoteIcon } from "@/components/notes/note-icon"
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { UnreadBadge } from "@/components/unread-badge"
import { useChannelAccounts, useNames } from "@/hooks/accounts"
import { useSavedUrl } from "@/hooks/channels"
import {
  useRecentChannels,
  useUnread,
  type RecentChannel,
  useOpenEvent,
} from "@/hooks/messages"
import { closeSearch, openSettings, useSearchDialog } from "@/hooks/navigation"
import { useRecentNotes, type RecentNote } from "@/hooks/notes"
import { rankOf, useMessageSearch } from "@/hooks/search"
import { channelPath, parseChannelLink } from "@/lib/channel-link"
import { noteText } from "@/service"

const SHOWN_CHANNELS = 6
const SHOWN_PEOPLE = 5
const SHOWN_NOTES = 5

/** Goes to any channel, person, note or message, also without a connection */
export function QuickSearch() {
  const isOpen = useSearchDialog()
  const [person, setPerson] = useState<string>()

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && closeSearch()}>
        <DialogContent
          showCloseButton={false}
          aria-describedby={undefined}
          // Opened from the keyboard many times a day, so nothing moves
          className="top-[12vh] flex max-h-[70vh] translate-y-0 flex-col gap-0 p-0 duration-0 max-sm:inset-0 max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:rounded-none max-sm:border-0 max-sm:pt-[env(safe-area-inset-top)] sm:max-w-xl data-open:animate-none data-closed:animate-none"
        >
          <DialogTitle className="sr-only">Search</DialogTitle>
          <SearchEverywhere onPerson={setPerson} />
        </DialogContent>
      </Dialog>
      <Dialog open={!!person} onOpenChange={() => setPerson(undefined)}>
        {person && <ProfileContent id={person} />}
      </Dialog>
    </>
  )
}

// MARK: Finding

/** The best matches first, `undefined` in place of a rank is no match */
function best<T>(items: T[], rank: (item: T) => number | undefined): T[] {
  const ranked: { item: T; rank: number }[] = []
  for (const item of items) {
    const found = rank(item)
    if (found !== undefined) ranked.push({ item, rank: found })
  }
  return ranked.sort((a, b) => a.rank - b.rank).map(({ item }) => item)
}

function useMatches(query: string) {
  const { account } = useAppContext()
  const nameOf = useNames()
  const accounts = useChannelAccounts()
  const channels = useRecentChannels()
  const notes = useRecentNotes(channels, { all: query !== "" })

  return useMemo(() => {
    const names = new Map<AutomergeUrl, string>()
    for (const { channelUrl, channel } of channels) {
      names.set(channelUrl, channel.name)
    }
    if (!query) return { names, channels, notes, people: [] }
    const people = [...new Set([account, ...accounts])]
    return {
      names,
      channels: best(channels, ({ channel }) =>
        rankOf(channel.name.toLowerCase(), query)
      ),
      people: best(people, (id) => rankOf(nameOf(id).toLowerCase(), query)),
      notes: best(notes, ({ note }) => {
        const inTitle = rankOf(note.title.toLowerCase(), query)
        if (inTitle !== undefined) return inTitle
        return noteText(note).toLowerCase().includes(query) ? 3 : undefined
      }),
    }
  }, [query, channels, notes, account, accounts, nameOf])
}

// MARK: SearchEverywhere

function SearchEverywhere({ onPerson }: { onPerson: (id: string) => void }) {
  const { account, workspace, service } = useAppContext()
  const navigate = useNavigate()
  const openEvent = useOpenEvent()
  const savedUrl = useSavedUrl()
  const [text, setText] = useState("")
  const link = parseChannelLink(text.trim())
  const query = link ? "" : text.trim().toLowerCase()

  const { names, channels, people, notes } = useMatches(query)
  const channelUrls = useMemo(() => {
    const channelUrls = [...names.keys()]
    if (savedUrl) channelUrls.push(savedUrl)
    return channelUrls
  }, [names, savedUrl])
  const search = useMessageSearch({ channelUrls, query })

  const isKnown = [...names.values()].some(
    (name) => name.toLowerCase() === query
  )
  // Not before the search ends: Enter takes what is first in the list
  const canCreate = query !== "" && search.isDone && !isKnown
  const isNothing =
    canCreate &&
    channels.length + people.length + notes.length + search.results.length === 0

  const go = (path: string) => {
    closeSearch()
    navigate(path)
  }

  const openLink = async () => {
    try {
      const channel = await service.channels.find(link!.channelUrl)
      if (!workspace.fullDoc().channelUrls.includes(channel.url)) {
        await service.channelList.open({ workspace, channel })
      }
      go(channelPath({ ...link, channelUrl: channel.url }))
    } catch (e) {
      const description = (e as Error).message
      toast.error("Could not open channel", { description })
    }
  }

  const create = async () => {
    try {
      const name = text.trim()
      const channel = await service.channels.create({ workspace, name })
      go(channelPath({ channelUrl: channel.url }))
    } catch (e) {
      const description = (e as Error).message
      toast.error("Could not create channel", { description })
    }
  }

  const pickNote = ({ channelUrl, noteUrl, info }: RecentNote) => {
    if (info.kind !== "event") {
      go(channelPath({ channelUrl, notes: noteUrl }))
      return
    }
    closeSearch()
    openEvent(channelUrl, noteUrl)
  }

  const pickPerson = (id: string) => {
    closeSearch()
    if (id === account) openSettings("profile")
    else onPerson(id)
  }

  return (
    <Command shouldFilter={false} label="Search">
      <CommandInput
        value={text}
        onValueChange={setText}
        placeholder="Channels, people, pages and messages"
      >
        <button
          type="button"
          onClick={closeSearch}
          className="cursor-pointer text-sm text-muted-foreground sm:hidden"
        >
          Cancel
        </button>
      </CommandInput>
      <CommandList className="flex-1 border-t">
        {link && (
          <CommandGroup>
            <CommandItem value="link" onSelect={openLink}>
              <Link2Icon />
              Open channel by its link
            </CommandItem>
          </CommandGroup>
        )}
        {channels.length > 0 && !link && (
          <CommandGroup heading={query ? "Channels" : "Recent channels"}>
            {channels.slice(0, SHOWN_CHANNELS).map((recent) => (
              <CommandItem
                key={recent.channelUrl}
                value={recent.channelUrl}
                onSelect={() =>
                  go(channelPath({ channelUrl: recent.channelUrl }))
                }
              >
                <ChannelResult {...recent} query={query} />
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {people.length > 0 && (
          <CommandGroup heading="People">
            {people.slice(0, SHOWN_PEOPLE).map((id) => (
              <CommandItem key={id} value={id} onSelect={() => pickPerson(id)}>
                <PersonResult id={id} query={query} />
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {notes.length > 0 && !link && (
          <CommandGroup heading={query ? "Pages" : "Recent pages"}>
            {notes.slice(0, SHOWN_NOTES).map((recent) => (
              <CommandItem
                key={recent.noteUrl}
                value={recent.noteUrl}
                onSelect={() => pickNote(recent)}
              >
                <NoteResult {...recent} query={query} />
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {search.results.length > 0 && (
          <CommandGroup heading="Messages">
            {search.results.map(({ channelUrl, message }) => (
              <CommandItem
                key={message.id}
                value={message.id}
                onSelect={() =>
                  go(channelPath({ channelUrl, messageId: message.id }))
                }
              >
                <MessageResult
                  message={message}
                  query={query}
                  channelName={names.get(channelUrl) ?? "Saved"}
                />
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
        {isNothing && (
          <p className="px-3 pt-4 pb-1 text-sm text-muted-foreground">
            Nothing found
          </p>
        )}
        {canCreate && (
          <CommandGroup>
            <CommandItem value="create" onSelect={create}>
              <SquarePenIcon />
              <span className="min-w-0 truncate">
                Create channel "<EmojiText text={text.trim()} />"
              </span>
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  )
}

// MARK: Results

function ChannelResult({
  channelUrl,
  channel,
  query,
}: RecentChannel & { query: string }) {
  const unread = useUnread(channelUrl)
  return (
    <>
      <ChannelIcon icon={channel.icon} className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">
        <Highlight text={channel.name} query={query} />
      </span>
      {unread.count > 0 && <UnreadBadge {...unread} />}
    </>
  )
}

function PersonResult({ id, query }: { id: string; query: string }) {
  const { account } = useAppContext()
  const nameOf = useNames()
  return (
    <>
      <AccountAvatar id={id} className="size-5" />
      <span className="min-w-0 truncate">
        <Highlight text={nameOf(id)} query={query} />
        {id === account && (
          <span className="text-muted-foreground"> (you)</span>
        )}
      </span>
    </>
  )
}

function NoteResult({
  note,
  info,
  channel,
  query,
}: RecentNote & { query: string }) {
  return (
    <>
      <NoteIcon kind={info.kind} />
      <span className="min-w-0 truncate">
        <Highlight text={note.title || "Untitled"} query={query} />
      </span>
      <span className="ml-auto max-w-2/5 shrink-0 truncate text-xs text-muted-foreground">
        #<EmojiText text={channel.name} />
      </span>
    </>
  )
}
