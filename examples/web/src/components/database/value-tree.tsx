import { useState } from "react"
import { ChevronRightIcon } from "lucide-react"

import type { AutomergeUrl } from "@automerge/automerge-repo"
import {
  isImmutableString,
  isValidAutomergeUrl,
} from "@automerge/automerge-repo"
import { formatSize, shrinkIdentifier } from "@/utilities"

const PAGE = 50

export interface ValueTreeProps {
  value: unknown
  /** Opens a document whose address is in the value */
  onOpen: (url: AutomergeUrl) => void
}

/** The contents of a document, closed branches are not rendered */
export function ValueTree({ value, onOpen }: ValueTreeProps) {
  return (
    <div className="font-mono text-xs">
      <Branch value={value as object} onOpen={onOpen} />
    </div>
  )
}

function isBranch(value: unknown): value is object {
  if (typeof value !== "object" || value === null) return false
  return (
    !(value instanceof Uint8Array) &&
    !(value instanceof Date) &&
    !isImmutableString(value)
  )
}

function Branch({ value, onOpen }: { value: object } & ValueTreeProps) {
  const [shown, setShown] = useState(PAGE)
  const fields = Object.entries(value)

  return (
    <ul>
      {fields.slice(0, shown).map(([name, field]) => (
        <Field key={name} name={name} value={field} onOpen={onOpen} />
      ))}
      {fields.length > shown && (
        <li>
          <button
            type="button"
            onClick={() => setShown(shown + PAGE)}
            className="py-0.5 pl-4 text-muted-foreground hover:text-foreground"
          >
            Show more, {fields.length - shown} left
          </button>
        </li>
      )}
    </ul>
  )
}

function Field({ name, value, onOpen }: { name: string } & ValueTreeProps) {
  const [isOpen, setIsOpen] = useState(false)
  const label = shrinkIdentifier(name, 12, 6)

  if (!isBranch(value)) {
    return (
      <li className="flex gap-2 py-0.5 pl-4">
        <span className="shrink-0 text-muted-foreground" title={name}>
          {label}
        </span>
        <Leaf value={value} onOpen={onOpen} />
      </li>
    )
  }

  const count = Object.keys(value).length
  return (
    <li>
      <button
        type="button"
        aria-expanded={isOpen}
        disabled={count === 0}
        onClick={() => setIsOpen(!isOpen)}
        title={name}
        className="group flex w-full items-center rounded-sm py-0.5 text-left outline-none focus-visible:bg-muted enabled:hover:bg-muted"
      >
        <ChevronRightIcon className="size-4 shrink-0 p-0.5 text-muted-foreground transition-transform group-disabled:invisible group-aria-expanded:rotate-90" />
        <span className="truncate">{label}</span>
        <span className="ml-2 shrink-0 text-muted-foreground">
          {Array.isArray(value) ? `[${count}]` : `{${count}}`}
        </span>
      </button>
      {isOpen && (
        <div className="ml-2 border-l pl-1">
          <Branch value={value} onOpen={onOpen} />
        </div>
      )}
    </li>
  )
}

function Leaf({ value, onOpen }: ValueTreeProps) {
  if (value instanceof Uint8Array) {
    return (
      <span className="text-muted-foreground">{formatSize(value.length)}</span>
    )
  }
  if (isValidAutomergeUrl(value)) {
    return (
      <button
        type="button"
        onClick={() => onOpen(value)}
        className="min-w-0 truncate underline underline-offset-2"
      >
        {shrinkIdentifier(value, 18, 6)}
      </button>
    )
  }
  const text = isImmutableString(value) ? value.val : value
  return <span className="min-w-0 wrap-anywhere">{JSON.stringify(text)}</span>
}
