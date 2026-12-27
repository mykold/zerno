import {
  CalendarIcon,
  CircleUserRoundIcon,
  FileIcon,
  FileQuestionMarkIcon,
  HashIcon,
  ImageIcon,
  KeyRoundIcon,
  MessageSquareIcon,
  Columns3Icon,
  NotebookPenIcon,
  UserIcon,
  type LucideIcon,
} from "lucide-react"

import { AccountName } from "@/components/account-name"
import { EmojiText } from "@/components/emoji"
import { isPhoto, type DatabaseEntry } from "@/service"
import { shortId } from "@/utilities"

const ICONS: Record<DatabaseEntry["kind"], LucideIcon> = {
  messages: MessageSquareIcon,
  files: FileIcon,
  channel: HashIcon,
  note: NotebookPenIcon,
  board: Columns3Icon,
  event: CalendarIcon,
  workspace: UserIcon,
  profile: CircleUserRoundIcon,
  access: KeyRoundIcon,
  unknown: FileQuestionMarkIcon,
}

export function EntryIcon({ entry }: { entry: DatabaseEntry }) {
  let Icon = ICONS[entry.kind]
  if (entry.kind === "files" && entry.files.some(isPhoto)) Icon = ImageIcon
  return <Icon className="size-3.5 shrink-0" />
}

export function EntryName({ entry }: { entry: DatabaseEntry }) {
  switch (entry.kind) {
    case "messages":
      return (
        <>
          Messages of <AccountName id={entry.author} />
        </>
      )
    case "files": {
      const [first, ...rest] = entry.files
      if (!first) return "Deleted files"
      if (rest.length === 0) return <EmojiText text={first.name} />
      return <EmojiText text={`${first.name} and ${rest.length} more`} />
    }
    case "channel":
      return "Channel details"
    case "note":
      return <EmojiText text={`Note ${entry.title}`.trim()} />
    case "board":
      return <EmojiText text={`Board ${entry.title}`.trim()} />
    case "event":
      return <EmojiText text={`Event ${entry.title}`.trim()} />
    case "profile":
      return (
        <>
          Profile of <AccountName id={entry.account} />
        </>
      )
    case "workspace":
      return "Your channels, contacts and drafts"
    case "unknown":
      return shortId(entry.url.replace("automerge:", ""))
    case "access":
      return entry.name
  }
}
