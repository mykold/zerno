import type { ReactNode } from "react"
import {
  BellIcon,
  CompassIcon,
  HashIcon,
  LockIcon,
  MessageSquareIcon,
  SmartphoneIcon,
  UserIcon,
  type LucideIcon,
} from "lucide-react"

import { Quoted } from "@/components/quoted"
import type { SettingsTab } from "@/hooks/navigation"

export interface Step {
  /** An element with a matching `data-tour`, or the middle of the screen */
  target?: string
  /** The settings open on it, closed without it */
  tab?: SettingsTab
  /** Pressing the target goes on, as Next does */
  isPressed?: boolean
  title: string
  text: ReactNode
}

export interface Topic {
  title: string
  icon: LucideIcon
  steps: Step[]
}

const OPEN_SETTINGS: Step = {
  target: "settings",
  isPressed: true,
  title: "Settings",
  text: "Press here to open them.",
}

export const BASICS: Topic = {
  title: "The basics",
  icon: CompassIcon,
  steps: [
    {
      target: "create-channel",
      title: "Create a channel",
      text: "A channel is a shared chat. Only the people you add can read it.",
    },
    {
      target: "open-channel",
      title: "Open a channel",
      text: "Paste the link of a channel that you were given access to.",
    },
    {
      target: "search-everywhere",
      title: "Search",
      text: "Finds channels, people, pages and messages, also without a connection.",
    },
    {
      target: "profile",
      title: "Your profile",
      text: "Your photo, name and account code.",
    },
    {
      target: "settings",
      title: "Settings",
      text: "Privacy, devices, notifications and the theme.",
    },
  ],
}

export const TOPICS: Topic[] = [
  BASICS,
  {
    title: "Profile",
    icon: UserIcon,
    steps: [
      {
        target: "profile",
        isPressed: true,
        title: "Your profile",
        text: "Press your name to open it.",
      },
      {
        target: "photo",
        tab: "profile",
        title: "Photo",
        text: "Press it to choose a photo and crop it.",
      },
      {
        target: "name",
        tab: "profile",
        title: "Name",
        text: "Type a name and press Enter. Everyone in your channels sees it.",
      },
      {
        target: "account-code",
        tab: "profile",
        title: "Account code",
        text: "Send it to someone, with it they add you to a channel.",
      },
    ],
  },
  {
    title: "Privacy",
    icon: LockIcon,
    steps: [
      OPEN_SETTINGS,
      {
        target: "tab-privacy",
        tab: "general",
        isPressed: true,
        title: "Privacy",
        text: "Press here next.",
      },
      {
        target: "privacy",
        tab: "privacy",
        title: "What others see",
        text: "Turn off what you want to keep to yourself. It applies at once, on all your devices.",
      },
    ],
  },
  {
    title: "Devices",
    icon: SmartphoneIcon,
    steps: [
      OPEN_SETTINGS,
      {
        target: "tab-devices",
        tab: "general",
        isPressed: true,
        title: "Devices",
        text: "Press here next.",
      },
      {
        target: "link-device",
        tab: "devices",
        title: "Link a device",
        text: (
          <>
            On the new device choose <Quoted>Link to an account</Quoted>. Scan
            its code with this one, or paste its link here.
          </>
        ),
      },
    ],
  },
  {
    title: "Notifications and theme",
    icon: BellIcon,
    steps: [
      OPEN_SETTINGS,
      {
        target: "theme",
        tab: "appearance",
        title: "Theme",
        text: "Light, dark, the same as your system, or one with your own colors.",
      },
      {
        target: "notifications",
        tab: "general",
        title: "Notifications",
        text: "Choose which messages to hear about while Zerno is in the background, and how.",
      },
    ],
  },
  {
    title: "Channels",
    icon: HashIcon,
    steps: [
      {
        target: "channels",
        title: "Your order",
        text: "Drag a channel to move it, on a phone hold it first. With the keyboard press Alt and an arrow key. The order is the same on all your devices, only you see it.",
      },
      {
        target: "members",
        title: "Members",
        text: "Opens the channel next to the chat: who is here and online, add people, change its name and icon, or close it.",
      },
      {
        target: "notes",
        title: "Pages",
        text: "Notes and kanban boards that the whole channel writes together, also offline. You see where others are, and can go back to any earlier version.",
      },
      {
        title: "Powers",
        text: "With read someone reads a channel, with edit also writes and adds people, with admin also removes anyone. One invite link lets one person in.",
      },
    ],
  },
  {
    title: "Messages",
    icon: MessageSquareIcon,
    steps: [
      {
        target: "message-input",
        title: "Writing",
        text: "Type @ to mention someone. Enter sends, Shift+Enter starts a new line, ↑ edits your last message.",
      },
      {
        title: "Messages",
        text: "Hover a message, or hold it on a phone, to react, reply, forward, save, edit or delete it.",
      },
      {
        target: "search",
        title: "Search",
        text: "Finds messages, links, photos and files in this channel and jumps to them.",
      },
      {
        title: "Offline",
        text: "Messages are encrypted and kept on this device. Write offline, they sync once you are back. The relay cannot read them.",
      },
    ],
  },
]
