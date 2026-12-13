import { useNavigate } from "react-router"
import type { AutomergeUrl } from "@automerge/automerge-repo"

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
import { useAppContext } from "@/app-context"
import { useSelectedChannelUrl } from "@/hooks/use-selected-channel-url"

export interface CloseChannelDialogProps {
  url: AutomergeUrl
  name: string
  open: boolean
  setOpen: (open: boolean) => void
}

export function CloseChannelDialog({
  url,
  name,
  open,
  setOpen,
}: CloseChannelDialogProps) {
  const navigate = useNavigate()
  const { workspace, service } = useAppContext()
  const selectedChannelUrl = useSelectedChannelUrl()

  const close = async () => {
    await service.workspaces.closeChannel({ workspace, channelId: url })
    if (selectedChannelUrl === url) navigate("/")
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Close{" "}
            <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-base font-normal">
              #<EmojiText text={name} />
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
            <Button variant="destructive" onClick={close} autoFocus>
              Close
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
