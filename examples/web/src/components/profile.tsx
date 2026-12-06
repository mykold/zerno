import { useMemo, useState } from "react"
import { Link } from "react-router"
import { CopyIcon, HashIcon } from "lucide-react"
import { toast } from "sonner"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import {
  ContactCard,
  encodeContactCard,
  useDocSelector,
  useDocuments,
  useMembers,
} from "zerno-react"

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { EmojiText } from "@/components/emoji"
import { IdentityAvatar } from "@/components/identity-avatar"
import { FullIdentifier } from "@/components/identifier"
import { useAppContext } from "@/app-context"
import { useAddressBook } from "@/hooks/use-address-book"
import { useContact } from "@/hooks/use-contact"
import type { ZernoChannel, ZernoMessageList } from "@/service"
import { formatDay, shrinkIdentifier } from "@/utilities"

export function Profile({ id }: { id: string }) {
  const { service } = useAppContext()
  const contact = useContact(id)
  const addressBook = useAddressBook()

  const [isSelf] = useState(() => service.zerno.identity.id("string") === id)
  const [cardJson] = useState(() =>
    isSelf ? service.zerno.identity.contactCard().toJson() : undefined
  )
  const card = cardJson ?? addressBook.get(id)

  const copy = async (text: string, what: string) => {
    await navigator.clipboard.writeText(text)
    toast.success(`${what} copied to clipboard`)
  }

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>Profile</DialogTitle>
        <DialogDescription className="sr-only">
          What you know about this person
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-4">
        <AvatarViewer id={id} />
        <div className="grid min-w-0">
          <div className="flex min-w-0 items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <p className="truncate text-lg font-medium">
                  <EmojiText text={contact?.name ?? shrinkIdentifier(id)} />
                </p>
              </TooltipTrigger>
              <FullIdentifier id={id} />
            </Tooltip>
            {isSelf && <Badge variant="secondary">You</Badge>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label="Copy"
                >
                  <CopyIcon />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => copy(id, "Identifier")}>
                  Copy identifier
                </DropdownMenuItem>
                {contact?.name && (
                  <DropdownMenuItem
                    onSelect={() => copy(contact.name!, "Name")}
                  >
                    Copy name
                  </DropdownMenuItem>
                )}
                {card && (
                  <DropdownMenuItem
                    onSelect={() =>
                      copy(
                        encodeContactCard(ContactCard.fromJson(card)),
                        "Contact card"
                      )
                    }
                  >
                    Copy contact card
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {contact?.name && (
            <p className="font-mono text-xs text-muted-foreground">
              {shrinkIdentifier(id)}
            </p>
          )}
        </div>
      </div>

      {!isSelf && (
        <ContactForm
          key={`${contact?.name}\n${contact?.note}`}
          id={id}
          name={contact?.name}
          note={contact?.note}
        />
      )}

      <MutualChannels id={id} />
    </div>
  )
}

// MARK: ContactForm

function ContactForm({
  id,
  name = "",
  note = "",
}: {
  id: string
  name?: string
  note?: string
}) {
  const { workspace, service } = useAppContext()
  const [nameDraft, setNameDraft] = useState(name)
  const [noteDraft, setNoteDraft] = useState(note)

  const changed = nameDraft.trim() !== name || noteDraft.trim() !== note

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    service.workspaces.editContact({
      workspace,
      id,
      contact: { name: nameDraft.trim(), note: noteDraft.trim() },
    })
    toast.success("Contact saved")
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-3">
      <div className="grid gap-2">
        <Label htmlFor="contact-name">Name</Label>
        <Input
          id="contact-name"
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          placeholder="e.g. Alice"
          autoComplete="off"
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="contact-note">Note</Label>
        <Textarea
          id="contact-note"
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          placeholder="e.g. Met at the meetup"
          className="min-h-16"
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Only you see these.</p>
        <Button type="submit" disabled={!changed}>
          Save
        </Button>
      </div>
    </form>
  )
}

// MARK: MutualChannels

interface MutualChannelRow {
  url: AutomergeUrl
  channel: ZernoChannel
  lastMessageAt?: number
  /** Position in the sidebar, later is newer */
  index: number
}

function MutualChannels({ id }: { id: string }) {
  const { workspace } = useAppContext()
  const channelUrls = useDocSelector(workspace, (d) => d.channels)
  const [channels] = useDocuments<ZernoChannel>(channelUrls, {
    suspense: false,
  })

  const listUrls = useMemo(() => {
    const urls: AutomergeUrl[] = []
    for (const channel of channels.values()) {
      const url = channel.messages[id]
      if (url) urls.push(url)
    }
    return urls
  }, [channels, id])
  const [messageLists] = useDocuments<ZernoMessageList>(listUrls, {
    suspense: false,
  })

  // Newest message of `id` first, then the channels opened last
  const rows = useMemo(() => {
    const rows: MutualChannelRow[] = []
    for (const [index, url] of channelUrls.entries()) {
      const channel = channels.get(url)
      if (!channel) continue
      const messageList = messageLists.get(channel.messages[id])
      const lastMessageAt = messageList?.messages.at(-1)?.createdAt
      rows.push({ url, channel, lastMessageAt, index })
    }
    rows.sort(
      (a, b) =>
        (b.lastMessageAt ?? 0) - (a.lastMessageAt ?? 0) || b.index - a.index
    )
    return rows
  }, [channelUrls, channels, messageLists, id])

  // Rows render nothing for channels without `id`, so the section hides
  // itself until one does
  return (
    <div className="hidden gap-2 has-[li]:grid">
      <Label>Channels</Label>
      <ScrollArea className="-mx-2 max-h-[min(16rem,40dvh)]">
        <ul className="grid gap-1 px-2">
          {rows.map((row) => (
            <MutualChannel key={row.url} id={id} {...row} />
          ))}
        </ul>
      </ScrollArea>
    </div>
  )
}

interface MutualChannelProps extends MutualChannelRow {
  id: string
}

function MutualChannel({
  url,
  channel,
  lastMessageAt,
  id,
}: MutualChannelProps) {
  const members = useMembers(channel.groupUrl)

  const member = members.find((member) => member.id === id)
  if (!member) return null

  return (
    <li>
      <DialogClose asChild>
        <Link
          to={`/channels/${url}`}
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent"
        >
          <HashIcon className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">
            <EmojiText text={channel.name} />
          </span>
          {lastMessageAt && (
            <span className="text-xs text-muted-foreground">
              {formatDay(lastMessageAt)}
            </span>
          )}
          <Badge variant="outline">
            {member.access.toString().toLowerCase()}
          </Badge>
        </Link>
      </DialogClose>
    </li>
  )
}

// MARK: AvatarViewer

function AvatarViewer({ id }: { id: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="Open avatar"
          className="shrink-0 cursor-zoom-in rounded-full"
        >
          <IdentityAvatar id={id} className="size-20" />
        </button>
      </DialogTrigger>
      <DialogContent className="w-auto max-w-none border-none bg-transparent p-0 shadow-none sm:max-w-none">
        <DialogTitle className="sr-only">Avatar</DialogTitle>
        <IdentityAvatar id={id} className="size-[min(80vw,80dvh)]" />
      </DialogContent>
    </Dialog>
  )
}
