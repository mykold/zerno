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
  key: keyof ZernoPrivacy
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
  const id = useId()
  return SWITCHES.map(({ key, title, about }) => (
    <Item key={key} size="xs" className="border-0 px-2">
      <ItemContent className="min-w-0">
        <ItemTitle>
          <Label htmlFor={`${id}-${key}`}>{title}</Label>
        </ItemTitle>
        <ItemDescription className="line-clamp-none">{about}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Switch
          id={`${id}-${key}`}
          checked={privacy[key] ?? false}
          onCheckedChange={(on) => onChange({ ...privacy, [key]: on })}
        />
      </ItemActions>
    </Item>
  ))
}
