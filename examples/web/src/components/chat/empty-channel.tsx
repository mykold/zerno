import { useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { PlusIcon } from "lucide-react"
import { toast } from "sonner"
import { useDocHandle, useGroupMembers } from "zerno-react"

import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { EmojiText } from "@/components/emoji"
import { AccountAvatar } from "@/components/account-avatar"
import { useAppContext } from "@/app-context"
import { useDetails } from "@/hooks/navigation"
import { useCanWrite, useSavedUrl } from "@/hooks/channels"
import { useSend } from "@/hooks/messages"
import type { ZernoChannel } from "@/service"

const SHOWN_MEMBERS = 5
const GREETINGS = ["👋 Hi everyone", "🎉"]

export interface EmptyChannelProps {
  channelUrl: AutomergeUrl
  channel: ZernoChannel
}

/** A channel without messages: invite someone, or say hi */
export function EmptyChannel({ channelUrl, channel }: EmptyChannelProps) {
  const { account } = useAppContext()
  const members = useGroupMembers(channel.group)
  const canWrite = useCanWrite(channelUrl)
  const details = useDetails(channelUrl)
  const isSaved = useSavedUrl() === channelUrl

  const name = <EmojiText text={channel.name} />
  const others = members.filter((member) => member.id !== account)

  if (isSaved) {
    return (
      <Empty className="flex-1">
        <EmptyHeader className="max-w-sm">
          <EmptyTitle className="text-lg">Nothing saved</EmptyTitle>
          <EmptyDescription className="text-sm">
            Save a message in any channel, or write here. Only you see it, on
            all your devices.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  if (others.length === 0 && canWrite) {
    return (
      <Empty className="flex-1">
        <EmptyHeader className="max-w-sm">
          <EmptyMedia className="flex items-center gap-1">
            <AccountAvatar id={account} className="size-10" />
            <span className="flex size-10 items-center justify-center rounded-full border border-dashed text-muted-foreground">
              <PlusIcon className="size-4" />
            </span>
          </EmptyMedia>
          <EmptyTitle className="text-lg">Only you are in #{name}</EmptyTitle>
          <EmptyDescription className="text-sm">
            Send an invite link, add someone by their account code, or pick from
            your contacts.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={() => details.open({ name: "add" })}>
            Add people
          </Button>
        </EmptyContent>
      </Empty>
    )
  }

  if (!canWrite) {
    return (
      <Empty className="flex-1">
        <EmptyHeader className="max-w-sm">
          <EmptyTitle className="text-lg">Nothing here yet</EmptyTitle>
          <EmptyDescription className="text-sm">
            Messages in #{name} show up here once someone writes.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <Empty className="flex-1">
      <EmptyHeader className="max-w-sm">
        <EmptyMedia className="flex -space-x-2">
          {members.slice(0, SHOWN_MEMBERS).map((member) => (
            <AccountAvatar
              key={member.id}
              id={member.id}
              className="size-10 ring-2 ring-background"
            />
          ))}
          {members.length > SHOWN_MEMBERS && (
            <span className="flex size-10 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground ring-2 ring-background">
              +{members.length - SHOWN_MEMBERS}
            </span>
          )}
        </EmptyMedia>
        <EmptyTitle className="text-lg">Say hi to #{name}</EmptyTitle>
        <EmptyDescription className="text-sm">
          Messages are end-to-end encrypted and stay on your devices.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Greetings channelUrl={channelUrl} />
      </EmptyContent>
    </Empty>
  )
}

// MARK: Greetings

function Greetings({ channelUrl }: { channelUrl: AutomergeUrl }) {
  const channel = useDocHandle<ZernoChannel>(channelUrl, { suspense: true })
  const send = useSend(channel)
  const [isSending, setIsSending] = useState(false)

  const greet = async (content: string) => {
    setIsSending(true)
    try {
      await send({ content })
    } catch (e) {
      toast.error("Could not send message", {
        description: (e as Error).message,
      })
    }
    setIsSending(false)
  }

  return (
    <div className="flex gap-2">
      {GREETINGS.map((greeting) => (
        <Button
          key={greeting}
          variant="outline"
          disabled={isSending}
          onClick={() => greet(greeting)}
        >
          <EmojiText text={greeting} />
        </Button>
      ))}
    </div>
  )
}
