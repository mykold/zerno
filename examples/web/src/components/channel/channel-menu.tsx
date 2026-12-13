import { useState } from "react"
import { useNavigate } from "react-router"
import { CopyIcon, EditIcon, TrashIcon, UsersIcon } from "lucide-react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { EmojiText } from "@/components/emoji"
import { MembersSheet } from "@/components/channel/members-sheet"
import { EditChannelSheet } from "@/components/channel/edit-channel-sheet"
import { useAppContext } from "@/app-context"
import { useSelectedChannelUrl } from "@/hooks/use-selected-channel-url"
import type { ZernoChannel } from "@/service"

export interface ChannelMenuProps {
  url: AutomergeUrl
  channel: ZernoChannel
  /** The trigger */
  children: React.ReactNode
}

/** The actions of a channel, in the sidebar and in its header */
export function ChannelMenu({ url, channel, children }: ChannelMenuProps) {
  const navigate = useNavigate()
  const { workspace, service } = useAppContext()
  const selectedChannelUrl = useSelectedChannelUrl()

  const [isGranting, setIsGranting] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [isClosing, setIsClosing] = useState(false)

  const copyUrl = () => {
    navigator.clipboard.writeText(url)
    toast.success("Channel URL copied to clipboard")
  }

  const close = async () => {
    await service.workspaces.closeChannel({ workspace, channelId: url })
    if (selectedChannelUrl === url) navigate("/")
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
        <DropdownMenuContent side="bottom" align="start" className="w-50 p-2">
          <DropdownMenuItem onClick={copyUrl}>
            <CopyIcon />
            Copy URL
          </DropdownMenuItem>
          <DropdownMenuItem variant="info" onClick={() => setIsGranting(true)}>
            <UsersIcon />
            Members
          </DropdownMenuItem>
          <DropdownMenuSeparator className="my-2" />
          <DropdownMenuItem onClick={() => setIsEditing(true)}>
            <EditIcon />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setIsClosing(true)}
          >
            <TrashIcon />
            Close
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <MembersSheet url={url} open={isGranting} setOpen={setIsGranting} />
      <EditChannelSheet url={url} open={isEditing} setOpen={setIsEditing} />
      <Dialog open={isClosing} onOpenChange={setIsClosing}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>
              Close{" "}
              <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-base font-normal">
                #<EmojiText text={channel.name} />
              </span>
              ?
            </DialogTitle>
            <DialogDescription>
              The channel leaves your sidebar, but you stay a member. Open it
              again by its URL at any time, as long as you still have power over
              it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <DialogClose asChild>
              <Button variant="destructive" onClick={close}>
                Close channel
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
