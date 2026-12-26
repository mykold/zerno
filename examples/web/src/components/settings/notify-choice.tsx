import { Choice } from "@/components/settings/choice"
import { NOTIFY_ABOUT_TEXT } from "@/lib/notify-about"
import { NOTIFY_ABOUT, type NotifyAbout } from "@/settings"

export interface NotifyChoiceProps {
  value: NotifyAbout
  onChange: (value: NotifyAbout) => void
}

export function NotifyChoice({ value, onChange }: NotifyChoiceProps) {
  return (
    <Choice
      label="Notify me about"
      value={value}
      options={NOTIFY_ABOUT}
      onChange={onChange}
      show={(about) => NOTIFY_ABOUT_TEXT[about].label}
    />
  )
}
