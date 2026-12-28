import { useId } from "react"

import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import type { ZernoPrivacy } from "@/service"

const SWITCHES: {
  key: Exclude<keyof ZernoPrivacy, "metadata">
  title: string
  about: string
}[] = [
  {
    key: "online",
    title: "Show when I'm online",
    about: "While Zerno is on your screen",
  },
  {
    key: "typing",
    title: "Show when I'm typing",
    about: "To the people in that channel",
  },
  {
    key: "seen",
    title: "Show when I was last seen",
    about:
      "To the hour, also while you are not shown online. Turning it off hides it, but the past hours stay in the history others have",
  },
  {
    key: "zone",
    title: "Show my time zone",
    about:
      "Others see your local time, also in events. It tells roughly where you are, and stays in the history others have",
  },
  {
    key: "device",
    title: "Show what I write on",
    about:
      "A phone, a tablet or a computer, never its name. Turning it off hides it, but it stays in the history others have",
  },
]

export interface PrivacySwitchesProps {
  privacy: ZernoPrivacy
  onChange: (privacy: ZernoPrivacy) => void
}

/** What is turned off is not sent at all */
export function PrivacySwitches({ privacy, onChange }: PrivacySwitchesProps) {
  return SWITCHES.map(({ key, title, about }) => (
    <PrivacySwitch
      key={key}
      title={title}
      about={about}
      checked={privacy[key] ?? false}
      onChange={(on) => onChange({ ...privacy, [key]: on })}
    />
  ))
}

export interface PrivacySwitchProps {
  title: string
  about: string
  checked: boolean
  onChange: (on: boolean) => void
}

export function PrivacySwitch({
  title,
  about,
  checked,
  onChange,
}: PrivacySwitchProps) {
  const id = useId()
  return (
    <Item size="xs" className="border-0 px-2">
      <ItemContent className="min-w-0">
        <ItemTitle>
          <Label htmlFor={id}>{title}</Label>
        </ItemTitle>
        <ItemDescription className="line-clamp-none">{about}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Switch id={id} checked={checked} onCheckedChange={onChange} />
      </ItemActions>
    </Item>
  )
}
