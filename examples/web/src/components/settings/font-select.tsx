import { useId, useState } from "react"

import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { installedFonts } from "@/lib/installed-fonts"

const BY_NAME = "by-name"

export interface FontSelectProps {
  label: string
  value: string
  /** What to choose from, by the name for CSS */
  ready: Record<string, string>
  onChange: (font: string) => void
}

/** One of the ready fonts, or any on this device by its name */
export function FontSelect({ label, value, ready, onChange }: FontSelectProps) {
  const listId = useId()
  // What is written, until another font is set from outside
  const [typed, setTyped] = useState<{ text: string; font: string }>()
  const text = typed?.font === value ? typed.text : undefined
  const isByName = text !== undefined || !(value in ready)
  const [installed, setInstalled] = useState<string[]>([])

  const choose = async (picked: string) => {
    if (picked !== BY_NAME) {
      setTyped(undefined)
      onChange(picked)
      return
    }
    setTyped({ text: "", font: value })
    setInstalled(await installedFonts())
  }

  return (
    <div className="grid gap-2">
      <Select value={isByName ? BY_NAME : value} onValueChange={choose}>
        <SelectTrigger aria-label={label} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" className="dark plain-look">
          {Object.entries(ready).map(([font, title]) => (
            <SelectItem key={font} value={font}>
              {title}
            </SelectItem>
          ))}
          <SelectItem value={BY_NAME}>Another on this device</SelectItem>
        </SelectContent>
      </Select>
      {isByName && (
        <>
          <Input
            aria-label={`${label}, its name`}
            placeholder="Name of the font"
            value={text ?? value}
            list={listId}
            onChange={(e) => {
              const text = e.target.value
              const font = text.trim() || value
              setTyped({ text, font })
              onChange(font)
            }}
          />
          <datalist id={listId}>
            {installed.map((font) => (
              <option key={font} value={font} />
            ))}
          </datalist>
        </>
      )}
    </div>
  )
}
