import { useEffect, useRef, useState } from "react"
import { usePresence } from "@automerge/react/slim"
import type { DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"

const TYPING_IDLE_MS = 3000

// Partial updates can reach a peer before the snapshot, so the identifier
// travels in the only field there is
type TypingState = { typing: string | null /* Identifier */ }

/**
 * Broadcasts whether `draft` is being typed and returns who else is typing
 *
 * @example
 * const [draft, setDraft] = useState("")
 * // Sends: typing while `draft` changes, idle after 3s or once it is cleared
 * const typers = useTyping(channelHandle, draft.trim())
 *
 * return (
 *   <>
 *     {typers.length > 0 && <p>{typers.join(", ")} typing...</p>}
 *     <textarea value={draft} onChange={(e) => setDraft(e.target.value)} />
 *   </>
 * )
 */
export function useTyping(handle: DocHandle<unknown>, draft: string) {
  const { account: myId } = useAppContext()

  const { peerStates, update } = usePresence<TypingState>({
    handle,
    initialState: { typing: null },
  })

  // `update` broadcasts on every call, so only send changes
  const sentRef = useRef(false)
  useEffect(() => {
    const send = (typing: boolean) => {
      if (sentRef.current === typing) return
      sentRef.current = typing
      update("typing", typing ? myId : null)
    }

    send(draft !== "")
    if (!draft) return

    const idle = setTimeout(() => send(false), TYPING_IDLE_MS)
    return () => clearTimeout(idle)
  }, [draft, update])

  // A heartbeat from a peer whose snapshot has not arrived yet adds it
  // without any state, and older clients send `typing: true`
  const typers = Object.values(peerStates.value)
    .map((peer) => peer.value?.typing)
    .filter((id): id is string => typeof id === "string" && id !== myId)

  return [...new Set(typers)]
}

// automerge-repo's Presence wire format, not exported by the package
const PRESENCE = "__presence"
// Presence's peer TTL: a peer that sent nothing for this long is gone
const PEER_TTL_MS = 45_000

type PresenceMessage =
  | { type: "heartbeat" | "goodbye" }
  | { type: "update"; channel: string; value: unknown }
  | { type: "snapshot"; state: { typing?: unknown } }

/**
 * Who is typing in `handle`, without joining its presence: no heartbeats are
 * sent, so it costs nothing on a channel nobody has open
 */
export function useTypers(handle: DocHandle<unknown> | undefined) {
  const { account: myId } = useAppContext()
  const [typing, setTyping] = useState<string[]>([])

  useEffect(() => {
    if (!handle) return
    const typers = new Map<string, string>()
    const timers = new Map<string, ReturnType<typeof setTimeout>>()

    const set = (sender: string, id: string | null) => {
      clearTimeout(timers.get(sender))
      if (id) {
        typers.set(sender, id)
        timers.set(
          sender,
          setTimeout(() => set(sender, null), PEER_TTL_MS)
        )
      } else if (!typers.delete(sender)) {
        return
      }
      setTyping([...new Set(typers.values())])
    }

    const onMessage = ({
      senderId,
      message,
    }: {
      senderId: string
      message: unknown
    }) => {
      if (typeof message !== "object" || message === null) return
      const presence = (message as Record<string, PresenceMessage>)[PRESENCE]
      if (!presence) return
      switch (presence.type) {
        case "goodbye":
          set(senderId, null)
          break
        case "heartbeat":
          if (typers.has(senderId)) set(senderId, typers.get(senderId)!)
          break
        case "update":
          if (presence.channel !== "typing") break
          set(
            senderId,
            typeof presence.value === "string" ? presence.value : null
          )
          break
        case "snapshot": {
          const id = presence.state?.typing
          set(senderId, typeof id === "string" ? id : null)
          break
        }
      }
    }

    handle.on("ephemeral-message", onMessage)
    return () => {
      handle.off("ephemeral-message", onMessage)
      timers.forEach(clearTimeout)
      setTyping([])
    }
  }, [handle])

  return typing.filter((id) => id !== myId)
}
