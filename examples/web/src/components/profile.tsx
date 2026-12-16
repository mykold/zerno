import { useMemo, useState } from "react"
import { Link } from "react-router"
import {
  CheckIcon,
  CopyIcon,
  HashIcon,
  KeyRoundIcon,
  PencilIcon,
} from "lucide-react"
import { toast } from "sonner"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { useDocSelector, useDocuments, useGroupMembers } from "zerno-react"

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Button } from "@/components/ui/button"
import { ItemDescription, ItemTitle } from "@/components/ui/item"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { EmojiText } from "@/components/emoji"
import { IdentityAvatar } from "@/components/identity-avatar"
import { List, ListButton } from "@/components/channel/channel-sheet/layout"
import { useAppContext } from "@/app-context"
import { useAddressBook } from "@/hooks/use-address-book"
import { useContact } from "@/hooks/use-contact"
import { useOnline } from "@/hooks/use-online"
import { useNames, useProfile } from "@/hooks/use-profiles"
import type { ZernoChannel, ZernoMessageList } from "@/service"
import { formatDay, formatSeen, shrinkIdentifier } from "@/utilities"
import { cn } from "cn"

/** Someone else; your own is in the settings */
export function Profile({ id }: { id: string }) {
  const contact = useContact(id)
  const ownName = useProfile(id)?.name
  const name = useNames()(id)
  const isKnown = useAddressBook().includes(id)
  const [editing, setEditing] = useState<"name" | "note">()
  const stopEditing = () => setEditing(undefined)

  return (
    <div className="grid gap-5">
      <DialogHeader className="flex-row items-center gap-4 pr-8">
        <AvatarViewer id={id} />
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex min-w-0 items-center gap-1">
            <DialogTitle className="truncate text-lg font-semibold">
              <EmojiText text={name} />
            </DialogTitle>
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              aria-label="Change the name you see"
              onClick={() => setEditing("name")}
            >
              <PencilIcon />
            </Button>
          </div>
          {contact?.name && ownName && (
            <p className="truncate text-sm text-muted-foreground">
              Goes by <EmojiText text={ownName} />
            </p>
          )}
          <Presence id={id} />
        </div>
        <DialogDescription className="sr-only">
          What you know about this person
        </DialogDescription>
      </DialogHeader>

      {editing === "name" && (
        <ContactEditor
          id={id}
          field="name"
          about={
            ownName
              ? `Only you see it. Empty shows ${ownName} again.`
              : "Only you see it."
          }
          placeholder={ownName ?? "e.g. Alice"}
          onClose={stopEditing}
        />
      )}

      {editing === "note" ? (
        <ContactEditor
          id={id}
          field="note"
          about="Only you see it."
          placeholder="e.g. Met at the meetup"
          onClose={stopEditing}
        />
      ) : (
        <Note text={contact?.note} onEdit={() => setEditing("note")} />
      )}

      <MutualChannels id={id} />

      <div className="border-t pt-2">
        {isKnown && (
          <CopyAccountCode id={id} about="To add them to a channel" />
        )}
        <div className="flex items-center justify-between py-2">
          <span className="text-xs text-muted-foreground">Identifier</span>
          <CopyIdentifier id={id} short />
        </div>
      </div>
    </div>
  )
}

// MARK: Note

function Note({ text, onEdit }: { text?: string; onEdit: () => void }) {
  return (
    <button
      type="button"
      onClick={onEdit}
      aria-label={text ? `Edit the note: ${text}` : undefined}
      className="flex cursor-pointer items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <span
        className={cn(
          "max-h-32 min-w-0 flex-1 overflow-y-auto text-sm wrap-break-word whitespace-pre-wrap",
          !text && "text-muted-foreground"
        )}
      >
        {text ? <EmojiText text={text} /> : "Add a note"}
      </span>
      <PencilIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
    </button>
  )
}

// MARK: CopyIdentifier

/** Copies the whole `id`; `short` also shows its short form */
export function CopyIdentifier({ id, short }: { id: string; short?: boolean }) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    await navigator.clipboard.writeText(id)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label="Copy identifier"
      className="flex w-fit shrink-0 items-center gap-1 rounded-sm font-mono text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      {short && shrinkIdentifier(id)}
      {copied ? (
        <CheckIcon className="size-3" />
      ) : (
        <CopyIcon className="size-3" />
      )}
    </button>
  )
}

// MARK: CopyAccountCode

/** Needs `id` to be known: yourself or someone you share a channel with */
export function CopyAccountCode({ id, about }: { id: string; about?: string }) {
  const { service } = useAppContext()

  const copy = async () => {
    try {
      const code = await service.workspaces.accountCode(id)
      await navigator.clipboard.writeText(code)
      toast.success("Account code copied to clipboard")
    } catch (e) {
      toast.error("Could not copy account code", {
        description: (e as Error).message,
      })
    }
  }

  return (
    <List>
      <ListButton
        icon={<KeyRoundIcon />}
        onClick={copy}
        actions={<CopyIcon className="size-4" />}
        chevron={false}
      >
        <ItemTitle className="font-normal">Copy account code</ItemTitle>
        {about && <ItemDescription>{about}</ItemDescription>}
      </ListButton>
    </List>
  )
}

// MARK: Presence

function Presence({ id }: { id: string }) {
  const isOnline = useOnline().has(id)
  const seen = useProfile(id)?.seen
  if (isOnline) {
    return (
      <p className="flex items-center gap-1.5 text-xs">
        <span aria-hidden className="size-2 rounded-full bg-online" />
        Online
      </p>
    )
  }
  if (!seen) return null
  return <p className="text-xs text-muted-foreground">{formatSeen(seen)}</p>
}

// MARK: ContactEditor

interface ContactEditorProps {
  id: string
  field: "name" | "note"
  about: string
  placeholder: string
  onClose: () => void
}

/** Your own name or note for someone */
function ContactEditor({
  id,
  field,
  about,
  placeholder,
  onClose,
}: ContactEditorProps) {
  const { workspace, service } = useAppContext()
  const { name = "", note = "" } = useContact(id) ?? {}
  const [draft, setDraft] = useState(field === "name" ? name : note)

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const contact = { name, note, [field]: draft.trim() }
    service.workspaces.editContact({ workspace, id, contact })
    onClose()
  }

  const Field = field === "name" ? Input : Textarea
  return (
    <form
      data-inline-editor
      onSubmit={save}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="grid gap-2"
    >
      <Field
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        aria-label={field === "name" ? "Your name for them" : "Note"}
        placeholder={placeholder}
        autoComplete="off"
        autoFocus
      />
      <div className="flex items-center gap-2">
        <p className="mr-auto text-xs text-muted-foreground">{about}</p>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" size="sm">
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
    <div className="hidden gap-1 has-[li]:grid">
      <h3 className="text-xs text-muted-foreground">Channels in common</h3>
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
  const members = useGroupMembers(channel.group)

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
            {member.power.toString().toLowerCase()}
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
          className="shrink-0 cursor-zoom-in rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <IdentityAvatar id={id} className="size-20" />
        </button>
      </DialogTrigger>
      <DialogContent className="w-auto max-w-none border-none bg-transparent p-0 shadow-none sm:max-w-none">
        <DialogTitle className="sr-only">Avatar</DialogTitle>
        <IdentityAvatar id={id} className="size-[min(80vw,80dvh,24rem)]" />
      </DialogContent>
    </Dialog>
  )
}
