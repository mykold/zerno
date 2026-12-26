import type { NotifyAbout } from "@/settings"

export const NOTIFY_ABOUT_TEXT: Record<
  NotifyAbout,
  { label: string; about: string }
> = {
  all: { label: "All", about: "Every new message" },
  forYou: {
    label: "For you",
    about: "Mentions, answers to you, and channels of two",
  },
  nothing: {
    label: "Nothing",
    about: "New messages are only counted in the list of channels",
  },
}
