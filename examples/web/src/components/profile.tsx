import { useMemo, useState } from "react"
import { Link } from "react-router"
import {
  CheckIcon,
  CopyIcon,
  HashIcon,
  KeyRoundIcon,
  SmartphoneIcon,
} from "lucide-react"
import { toast } from "sonner"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import {
  useDevices,
  useDocSelector,
  useDocuments,
  useGroupMembers,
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
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Button } from "@/components/ui/button"
import { ItemTitle } from "@/components/ui/item"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { EmojiText } from "@/components/emoji"
import { Identicon, IdentityAvatar } from "@/components/identity-avatar"
import { ProfileFields, type ProfileDraft } from "@/components/profile-fields"
import { FullIdentifier } from "@/components/identifier"
import { List, ListButton } from "@/components/channel/channel-sheet/layout"
import { DevicesDialog } from "@/components/sidebar/settings-dialog"
import { useAppContext } from "@/app-context"
import { useAddressBook } from "@/hooks/use-address-book"
import { useContact } from "@/hooks/use-contact"
import { useOnline } from "@/hooks/use-online"
import { useNames, useProfile } from "@/hooks/use-profiles"
import {
  cleanName,
  type ZernoChannel,
  type ZernoMessageList,
  type ZernoProfile,
} from "@/service"
import { formatDay, formatSeen, shrinkIdentifier } from "@/utilities"

export function Profile({ id }: { id: string }) {
  const { account, service } = useAppContext()
  const contact = useContact(id)
  const profile = useProfile(id)
  const name = useNames()(id)
  const hasName = Boolean(contact?.name ?? profile?.name)
  const addressBook = useAddressBook()

  const isSelf = account === id
  const isKnown = isSelf || addressBook.includes(id)

  const copyAccountCode = async () => {
    try {
      await navigator.clipboard.writeText(
        await service.workspaces.accountCode(id)
      )
      toast.success("Account code copied to clipboard")
    } catch (e) {
      toast.error("Could not copy account code", {
        description: (e as Error).message,
      })
    }
  }

  return (
    <div className="grid gap-4">
      <DialogHeader className="flex-row items-center gap-3 pr-8">
        {/* Yours is in the form below */}
        {!(isSelf && profile) && <AvatarViewer id={id} />}
        <div className="grid min-w-0 gap-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <DialogTitle className="truncate text-base">
                  <EmojiText text={name} />
                </DialogTitle>
              </TooltipTrigger>
              <FullIdentifier id={id} />
            </Tooltip>
            {isSelf && <Badge variant="secondary">you</Badge>}
            {!hasName && <CopyIdentifier id={id} />}
          </div>
          {hasName && <CopyIdentifier id={id} short />}
          {!isSelf && <Presence id={id} />}
        </div>
        <DialogDescription className="sr-only">
          What you know about this person
        </DialogDescription>
      </DialogHeader>

      {isKnown && (
        <List>
          <ListButton
            icon={<KeyRoundIcon />}
            onClick={copyAccountCode}
            actions={<CopyIcon className="size-4" />}
            chevron={false}
          >
            <ItemTitle className="font-normal">Copy account code</ItemTitle>
          </ListButton>
          {isSelf && <DevicesRow />}
        </List>
      )}

      {isSelf && profile && (
        <ProfileForm
          key={`${profile.name}\n${profile.avatar?.id}`}
          id={id}
          profile={profile}
        />
      )}

      {!isSelf && (
        <ContactForm
          key={`${contact?.name}\n${contact?.note}`}
          id={id}
          ownName={profile?.name}
          name={contact?.name}
          note={contact?.note}
        />
      )}

      <MutualChannels id={id} />
    </div>
  )
}

// MARK: CopyIdentifier

/** Copies the whole `id`; `short` also shows its short form */
function CopyIdentifier({ id, short }: { id: string; short?: boolean }) {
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

// MARK: DevicesRow

function DevicesRow() {
  const { account } = useAppContext()
  const devices = useDevices(account)
  const [open, setOpen] = useState(false)

  return (
    <>
      <ListButton
        icon={<SmartphoneIcon />}
        onClick={() => setOpen(true)}
        actions={<span className="tabular-nums">{devices.length}</span>}
      >
        <ItemTitle className="font-normal">Devices</ItemTitle>
      </ListButton>
      <DevicesDialog open={open} onOpenChange={setOpen} />
    </>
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

// MARK: ProfileForm

function ProfileForm({ id, profile }: { id: string; profile: ZernoProfile }) {
  const { workspace, service } = useAppContext()
  const saved = { name: profile.name ?? "", avatar: profile.avatar }
  const [draft, setDraft] = useState<ProfileDraft>(saved)
  const [isSaving, setIsSaving] = useState(false)

  const changed =
    cleanName(draft.name) !== saved.name ||
    draft.avatar?.id !== saved.avatar?.id

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSaving(true)
    try {
      await service.profiles.edit({ workspace, ...draft })
      toast.success("Profile saved")
    } catch (e) {
      toast.error("Could not save your profile", {
        description: (e as Error).message,
      })
    }
    setIsSaving(false)
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-3">
      <ProfileFields
        draft={draft}
        onChange={(changes) => setDraft((d) => ({ ...d, ...changes }))}
        fallback={<Identicon id={id} className="size-14" />}
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Everyone in your channels sees these.
        </p>
        <Button type="submit" disabled={!changed || isSaving}>
          Save
        </Button>
      </div>
    </form>
  )
}

// MARK: ContactForm

function ContactForm({
  id,
  ownName,
  name = "",
  note = "",
}: {
  id: string
  /** The name they chose themselves */
  ownName?: string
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
      <div className="grid gap-1">
        <Label
          className="text-xs font-normal text-muted-foreground"
          htmlFor="contact-name"
        >
          Your name for them
        </Label>
        <Input
          id="contact-name"
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          placeholder={ownName ?? "e.g. Alice"}
          autoComplete="off"
        />
        {name && ownName && (
          <p className="text-xs text-muted-foreground">
            They call themselves <EmojiText text={ownName} />
          </p>
        )}
      </div>
      <div className="grid gap-1">
        <Label
          className="text-xs font-normal text-muted-foreground"
          htmlFor="contact-note"
        >
          Note
        </Label>
        <Textarea
          id="contact-note"
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          placeholder="e.g. Met at the meetup"
          className="min-h-16"
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Only you see these.</p>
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
      <h3 className="text-xs text-muted-foreground">Channels</h3>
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
          <IdentityAvatar id={id} className="size-12" />
        </button>
      </DialogTrigger>
      <DialogContent className="w-auto max-w-none border-none bg-transparent p-0 shadow-none sm:max-w-none">
        <DialogTitle className="sr-only">Avatar</DialogTitle>
        <IdentityAvatar id={id} className="size-[min(80vw,80dvh,24rem)]" />
      </DialogContent>
    </Dialog>
  )
}
