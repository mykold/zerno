import { useCallback, useEffect, useRef, useState } from "react"

interface BoardFieldProps {
  label: string
  value: string
  canWrite: boolean
  /** Empty, it goes back to what it was */
  required?: boolean
  multiline?: boolean
  placeholder?: string
  className?: string
  onSave: (before: string, after: string) => Promise<void>
}

/** Text of a board. A change is stored forever, so it is written on leaving */
export function BoardField({
  label,
  value,
  canWrite,
  required,
  multiline,
  placeholder,
  className,
  onSave,
}: BoardFieldProps) {
  const draft = useRef<{ before: string; text: string }>(undefined)
  const [text, setText] = useState<string>()

  const save = useCallback(async () => {
    if (!draft.current) return
    const { before, text } = draft.current
    draft.current = undefined
    const after = multiline ? text : text.trim()
    if (after !== before && (after || !required)) await onSave(before, after)
    if (!draft.current) setText(undefined)
  }, [multiline, required, onSave])

  // Closing a dialog or the page does not blur what is in it
  const saveLast = useRef(save)
  useEffect(() => {
    saveLast.current = save
  }, [save])
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) saveLast.current()
    }
    document.addEventListener("visibilitychange", onHide)
    return () => {
      document.removeEventListener("visibilitychange", onHide)
      saveLast.current()
    }
  }, [])

  const props = {
    "aria-label": label,
    value: text ?? value,
    placeholder,
    className,
    readOnly: !canWrite,
    autoComplete: "off",
    "data-emoji-codes": true,
    onChange: (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => {
      const { value: typed } = e.currentTarget
      draft.current = { before: draft.current?.before ?? value, text: typed }
      setText(typed)
    },
    onBlur: save,
  }
  if (multiline) return <textarea {...props} />
  return (
    <input
      {...props}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing) return
        e.currentTarget.blur()
      }}
    />
  )
}
