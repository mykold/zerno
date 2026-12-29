import { ColorPicker } from "@/components/color-picker"
import { ResetAction } from "@/components/settings/reset-action"

export interface ColorRowProps {
  title: string
  color: string
  onChange: (color: string) => void
  onReset?: () => void
}

export function ColorRow({ title, color, onChange, onReset }: ColorRowProps) {
  return (
    <div className="flex h-10 items-center gap-2">
      <span className="flex-1">{title}</span>
      <ResetAction title={title} onReset={onReset} />
      <ColorPicker
        label={title}
        value={color}
        onChange={onChange}
        className="dark plain-look"
      />
    </div>
  )
}
