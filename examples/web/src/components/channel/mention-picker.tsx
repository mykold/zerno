import type { DocHandle } from "zerno-react"
import { useGroupMembers } from "zerno-react"

import { AccountAvatar } from "@/components/account-avatar"
import { useAppContext } from "@/app-context"
import { useNames } from "@/hooks/accounts"
import type { ZernoChannel } from "@/service"
import { shortId } from "@/utilities"
import { useSuggestionPicker } from "./suggestion-picker"

const MAX_SUGGESTIONS = 8

// `@` at the start or after a space, up to the caret
const QUERY_PATTERN = /(?:^|\s)@([^\s@]*)$/

/**
 * Suggests channel members while an `@` is typed. The draft shows
 * `@label`, {@link toMessage} turns the picked ones into `@<identifier>`.
 * Picked labels live in the workspace draft, so any device can send it
 */
export function useMentionPicker(
  channel: DocHandle<ZernoChannel>,
  content: string,
  setContent: (content: string) => void,
  textarea: React.RefObject<HTMLTextAreaElement | null>
) {
  const { service, workspace, account: myId } = useAppContext()
  const members = useGroupMembers(channel.fullDoc().group)
  const nameOf = useNames()

  // The draft knows who is mentioned by the label, so two people never share
  // one
  const labelOf = (id: string) => {
    const name = nameOf(id)
    const isShared = members.some(
      (member) => member.id !== id && nameOf(member.id) === name
    )
    return isShared ? `${name} (${shortId(id)})` : name
  }

  const picker = useSuggestionPicker({
    label: "Mention",
    content,
    setContent,
    textarea,
    pattern: QUERY_PATTERN,
    suggest: (query) =>
      members
        .filter((member) => member.id !== myId)
        .map((member) => ({ id: member.id, label: labelOf(member.id) }))
        .filter(
          ({ id, label }) =>
            label.toLowerCase().includes(query.toLowerCase()) ||
            id.startsWith(query.toLowerCase())
        )
        .slice(0, MAX_SUGGESTIONS)
        .map(({ id, label }) => ({
          id,
          text: `@${label} `,
          onPick: () =>
            service.drafts.mention({
              workspace,
              channelUrl: channel.url,
              label,
              id,
            }),
          row: (
            <>
              <AccountAvatar id={id} className="size-5" />
              <span className="truncate">{label}</span>
              <span className="ms-auto font-mono text-xs text-muted-foreground">
                {shortId(id)}
              </span>
            </>
          ),
        })),
  })

  /** The message to send: picked labels become `@<identifier>` */
  const toMessage = (draft: string) => {
    const mentions = workspace.fullDoc().drafts[channel.url]?.mentions ?? {}
    let message = draft
    for (const [label, id] of Object.entries(mentions)) {
      message = message.split(`@${label}`).join(`@${id}`)
    }
    return message
  }

  return { ...picker, toMessage }
}
