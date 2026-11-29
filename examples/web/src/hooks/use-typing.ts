import { useEffect, useRef, useState } from "react"
import { usePresence, type DocHandle } from "@automerge/react/slim"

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
  const { service } = useAppContext()

  const [myId] = useState(() => service.zerno.identity.id("string"))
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
  const typers = peerStates.peers
    .map((peer) => peer.value?.typing)
    .filter((id): id is string => typeof id === "string" && id !== myId)

  return [...new Set(typers)]
}
