import { useState } from "react"
import { WebSocketNetworkAdapter } from "@automerge/automerge-repo-subduction-network-websocket"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import { InviteRevokedError, InviteUsedError, fromBase64 } from "zerno-core"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useAppContext } from "@/app-context"
import { useInviteLink } from "@/hooks/links"
import { useRelayConnected } from "@/hooks/relay"
import { channelPath } from "@/lib/channel-link"
import { hasExpired } from "@/lib/invite-link"
import { settings } from "@/settings"

const JOIN_TIMEOUT = 60_000 /* ms */

function whyNotJoined(error: Error, wasMember: boolean): string {
  const isUsed = error instanceof InviteUsedError
  const isRevoked = error instanceof InviteRevokedError
  if (wasMember && (isUsed || isRevoked)) {
    return "You were removed from it. Ask for a new link."
  }
  if (isUsed) return "Each link lets one person in. Ask for a new one."
  if (isRevoked) return "The link was used or revoked. Ask for a new one."
  if (error.name === "TimeoutError") {
    return "The channel did not answer. Try again later."
  }
  return error.message
}

// Opened from an invite link, so it asks first: the link may come from anyone
export function JoinChannelDialog() {
  const { workspace, service } = useAppContext()
  const [invite, forget] = useInviteLink()
  const [isJoining, setIsJoining] = useState(false)
  const navigate = useNavigate()
  const isOnline = useRelayConnected()
  const isExpired = !!invite && hasExpired(invite)

  let about = `You will be able to ${invite?.power} this channel.`
  if (!isOnline) about = "You're offline. Connect to the internet to join."
  if (isExpired) about = "This link expired. Ask for a new one."

  const join = async () => {
    if (!invite) return
    setIsJoining(true)
    const network = settings.relay.endpoints.map(
      (url) => new WebSocketNetworkAdapter(url)
    )
    try {
      const result = await service.channels.join({
        workspace,
        invite,
        network,
        relays: [fromBase64(settings.relay.key)],
        signal: AbortSignal.timeout(JOIN_TIMEOUT),
      })
      if (result === "member") {
        toast.success(`You're already in #${invite.name}`)
      } else {
        toast.success(`Joined #${invite.name}`)
      }
      navigate(channelPath({ channelUrl: invite.channelUrl }))
    } catch (e) {
      const wasMember = workspace
        .fullDoc()
        .channelUrls.includes(invite.channelUrl)
      const description = whyNotJoined(e as Error, wasMember)
      toast.error("Could not join the channel", { description })
    }
    setIsJoining(false)
    forget()
  }

  return (
    <Dialog
      open={invite !== undefined}
      onOpenChange={(open) => !open && !isJoining && forget()}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Join #{invite?.name}?</DialogTitle>
          <DialogDescription>{about}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={forget} disabled={isJoining}>
            Cancel
          </Button>
          <Button
            onClick={join}
            disabled={isJoining || !isOnline || isExpired}
            autoFocus
          >
            {isJoining ? "Joining..." : "Join"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
