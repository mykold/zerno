import { XIcon } from "lucide-react"
import { useNavigate } from "react-router"
import { cn } from "cn"
import { Power, useGroupMembers, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { EmojiText } from "@/components/emoji"
import { Button } from "@/components/ui/button"
import { useDroppedFiles } from "@/hooks/files"
import type { ZernoChannel } from "@/service"

const ignoreFiles = () => {}

/** Stands where the composer is for those who cannot write */
function Notice({ className, ...props }: React.ComponentProps<"footer">) {
  // Without it the browser leaves the app and opens a dropped file
  useDroppedFiles(ignoreFiles)
  return (
    <footer
      className={cn(
        "shrink-0 bg-background px-3 pt-1 pb-3 text-center text-sm md:px-6",
        className
      )}
      {...props}
    />
  )
}

interface NoticeProps {
  channel: DocHandle<ZernoChannel>
}

export function NoAccessNotice({ channel }: NoticeProps) {
  const { service, workspace } = useAppContext()
  const navigate = useNavigate()

  const close = async () => {
    await service.channelList.close({ workspace, channelUrl: channel.url })
    navigate("/")
  }

  return (
    <Notice className="flex flex-col items-center gap-2">
      <p>
        You no longer have access to{" "}
        <span className="font-medium">
          #<EmojiText text={channel.fullDoc().name} />
        </span>
        .
      </p>
      <p className="text-muted-foreground">
        You see the messages loaded now until you reload. New ones no longer
        reach you.
      </p>
      <Button variant="destructive" size="sm" onClick={close}>
        <XIcon />
        Close
      </Button>
    </Notice>
  )
}

export function ReadOnlyNotice() {
  return (
    <Notice className="text-muted-foreground">
      You can read this channel, but not write in it.
    </Notice>
  )
}

// TODO(old-channels)
/** For a channel of an older version: only an admin can upgrade it */
export function UpgradeNotice({ channel }: NoticeProps) {
  const { account } = useAppContext()
  const members = useGroupMembers(channel.fullDoc().group)
  const me = members.find((member) => member.id === account)
  const isAdmin = me?.power.atLeast(Power.admin())
  return (
    <Notice className="text-muted-foreground">
      {isAdmin
        ? "Upgrading this channel. You can write in it in a moment."
        : "An admin has to open Zerno once to upgrade this channel. Until then you can only read it."}
    </Notice>
  )
}
