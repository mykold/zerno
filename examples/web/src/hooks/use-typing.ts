import { useEffect, useRef, useState } from "react"
import { usePresence, type DocHandle } from "@automerge/react/slim"

import { useAppContext } from "@/app-context"

const TYPING_IDLE_MS = 3000

type TypingState = { id: string; typing: boolean }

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
    initialState: { id: myId, typing: false },
  })

  // `update` broadcasts on every call, so only send changes
  const sentRef = useRef(false)
  useEffect(() => {
    const send = (typing: boolean) => {
      if (sentRef.current === typing) return
      sentRef.current = typing
      update("typing", typing)
    }

    send(draft !== "")
    if (!draft) return

    const idle = setTimeout(() => send(false), TYPING_IDLE_MS)
    return () => clearTimeout(idle)
  }, [draft, update])

  const typers = peerStates.peers
    .filter((peer) => peer.value.typing && peer.value.id !== myId)
    .map((peer) => peer.value.id)

  return [...new Set(typers)]
}
