import { useState } from "react"
import type { DocHandle } from "zerno-react"
import { useGroupMembers } from "zerno-react"

import { IdentityAvatar } from "@/components/identity-avatar"
import { useAppContext } from "@/app-context"
import { useNames } from "@/hooks/use-profiles"
import type { ZernoChannel } from "@/service"
import { cn } from "cn"
import { shrinkIdentifier } from "@/utilities"

const MAX_SUGGESTIONS = 8

// `@` at the start or after a space, up to the caret
const QUERY_PATTERN = /(?:^|\s)@([^\s@]*)$/

interface Suggestion {
  id: string
  label: string
}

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

  const [caret, setCaret] = useState(0)
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState<string | null>(null)

  const before = content.slice(0, caret)
  const query = QUERY_PATTERN.exec(before)?.[1]

  // The draft knows who is mentioned by the label, so two people never share
  // one
  const labelOf = (id: string) => {
    const name = nameOf(id)
    const isShared = members.some(
      (member) => member.id !== id && nameOf(member.id) === name
    )
    return isShared ? `${name} (${shrinkIdentifier(id)})` : name
  }

  const suggestions: Suggestion[] =
    query === undefined || before === dismissed
      ? []
      : members
          .filter((member) => member.id !== myId)
          .map((member) => ({
            id: member.id,
            label: labelOf(member.id),
          }))
          .filter(
            ({ id, label }) =>
              label.toLowerCase().includes(query.toLowerCase()) ||
              id.startsWith(query.toLowerCase())
          )
          .slice(0, MAX_SUGGESTIONS)

  const pick = (suggestion: Suggestion) => {
    const start = before.length - query!.length - 1
    const inserted = `@${suggestion.label} `
    service.workspaces.drafts.mention({
      workspace,
      channelUrl: channel.url,
      label: suggestion.label,
      id: suggestion.id,
    })
    setContent(content.slice(0, start) + inserted + content.slice(caret))

    const next = start + inserted.length
    setCaret(next)
    setActive(0)
    requestAnimationFrame(() => textarea.current?.setSelectionRange(next, next))
  }

  /** Handles the key when the picker is open, returns whether it did */
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (suggestions.length === 0) return false
    const index = Math.min(active, suggestions.length - 1)

    switch (e.key) {
      case "ArrowDown":
        setActive((index + 1) % suggestions.length)
        break
      case "ArrowUp":
        setActive((index - 1 + suggestions.length) % suggestions.length)
        break
      case "Enter":
      case "Tab":
        pick(suggestions[index])
        break
      case "Escape":
        setDismissed(before)
        break
      default:
        return false
    }

    e.preventDefault()
    return true
  }

  /** The message to send: picked labels become `@<identifier>` */
  const toMessage = (draft: string) => {
    const mentions = workspace.fullDoc().drafts?.[channel.url]?.mentions ?? {}
    let message = draft
    for (const [label, id] of Object.entries(mentions)) {
      message = message.split(`@${label}`).join(`@${id}`)
    }
    return message
  }

  const trackCaret = (e: React.SyntheticEvent<HTMLTextAreaElement>) =>
    setCaret(e.currentTarget.selectionStart)

  const list = suggestions.length > 0 && (
    <ul
      role="listbox"
      aria-label="Mention"
      className="grid gap-0.5 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
    >
      {suggestions.map((suggestion, i) => (
        <li
          key={suggestion.id}
          role="option"
          aria-selected={i === Math.min(active, suggestions.length - 1)}
          // Keeps focus in the textarea
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => pick(suggestion)}
          className={cn(
            "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm",
            "aria-selected:bg-accent aria-selected:text-accent-foreground"
          )}
        >
          <IdentityAvatar id={suggestion.id} className="size-5" />
          <span className="truncate">{suggestion.label}</span>
          <span className="ms-auto font-mono text-xs text-muted-foreground">
            {shrinkIdentifier(suggestion.id)}
          </span>
        </li>
      ))}
    </ul>
  )

  return { list, onKeyDown, toMessage, trackCaret }
}
