import { useEffect, useState, useSyncExternalStore } from "react"

import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
} from "@/components/ui/popover"

const TOUR_DONE_KEY = "zerno-web.tour-done"

interface Step {
  // An element with a matching `data-tour`, the step is left out without
  // it; a step without a target is shown in the middle of the screen
  target?: string
  title: string
  text: string
}

const BASICS: Step[] = [
  {
    target: "create-channel",
    title: "Create a channel",
    text: "A channel is a shared chat. Only the people you add can read it.",
  },
  {
    target: "open-channel",
    title: "Open a channel",
    text: "Paste the URL of a channel you were given access to.",
  },
  {
    target: "members",
    title: "Channel",
    text: "Who is here, adding people, their power, renaming and closing.",
  },
  {
    target: "account",
    title: "Your account",
    text: "Your profile and account code, your devices, the theme and settings.",
  },
]

const MORE: Step[] = [
  {
    target: "message-input",
    title: "Writing",
    text: "Type @ to mention someone. Enter sends, Shift+Enter starts a new line, ↑ edits your last message.",
  },
  {
    title: "Messages",
    text: "Hover a message, or hold it on a phone, to react, reply, copy, edit or delete it.",
  },
  {
    target: "search",
    title: "Search",
    text: "Finds messages in this channel and jumps to them.",
  },
  {
    title: "Powers",
    text: "With read someone reads a channel, with edit also writes and adds people, with admin also removes anyone. One invite link lets one person in.",
  },
  {
    target: "account",
    title: "Profile and privacy",
    text: "Set your name and photo in Profile. In Settings, choose whether others see when you are online, typing or were last here.",
  },
  {
    target: "account",
    title: "Your devices",
    text: "On a new device choose Link to an account, then scan its code from Devices. Each device reads and writes as you.",
  },
  {
    title: "Offline",
    text: "Messages are encrypted and kept on this device. Write offline, they sync once you are back. The relay cannot read them.",
  },
  {
    target: "account",
    title: "Notifications",
    text: "Turn on notifications and sound in Settings to hear about messages while Zerno is in the background.",
  },
]

// MARK: Store

let isRunning = localStorage.getItem(TOUR_DONE_KEY) === null
const listeners = new Set<() => void>()

export function startTour() {
  isRunning = true
  for (const listener of listeners) listener()
}

function stopTour() {
  localStorage.setItem(TOUR_DONE_KEY, "1")
  isRunning = false
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// MARK: Tour

/** Steps over the controls on screen; steps whose control is hidden are left out */
export function Tour() {
  const running = useSyncExternalStore(subscribe, () => isRunning)
  if (!running) return null
  return <TourSteps />
}

function TourSteps() {
  const [steps, setSteps] = useState<Step[]>([])
  const [isMore, setIsMore] = useState(false)
  const [index, setIndex] = useState(0)
  const step = steps[index]
  const rect = useRect(step?.target)

  // Waits a moment for the app to render after onboarding
  useEffect(() => {
    const timer = setTimeout(() => {
      const shown = shownSteps(BASICS)
      if (shown.length === 0) stopTour()
      setSteps(shown)
    }, 600)
    return () => clearTimeout(timer)
  }, [])
  if (!step) return null

  const showMore = () => {
    setIsMore(true)
    setSteps(shownSteps(MORE))
    setIndex(0)
  }

  const isLast = index === steps.length - 1
  // Around the target, or nothing left undimmed in the middle of the screen
  const box = rect
    ? {
        top: rect.top - 4,
        left: rect.left - 4,
        width: rect.width + 8,
        height: rect.height + 8,
      }
    : { top: innerHeight / 3, left: innerWidth / 2, width: 0, height: 0 }
  return (
    <Popover open onOpenChange={(open) => !open && stopTour()}>
      <PopoverAnchor asChild>
        <div
          aria-hidden
          className="pointer-events-none fixed z-50 rounded-lg shadow-[0_0_0_9999px_rgb(0_0_0/0.6)] transition-all duration-200"
          style={box}
        />
      </PopoverAnchor>
      <PopoverContent
        side="bottom"
        align={rect ? "start" : "center"}
        collisionPadding={12}
        className="z-50 w-72"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <PopoverHeader>
          <PopoverTitle>{step.title}</PopoverTitle>
          <PopoverDescription>{step.text}</PopoverDescription>
        </PopoverHeader>
        <div className="flex items-center gap-2 pt-2">
          <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
            {index + 1} of {steps.length}
          </span>
          <span className="ml-auto" />
          {!isLast && (
            <Button variant="ghost" size="sm" onClick={stopTour}>
              Skip
            </Button>
          )}
          {isLast && !isMore && (
            <Button variant="outline" size="sm" onClick={showMore}>
              More tips
            </Button>
          )}
          {index > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIndex(index - 1)}
            >
              Back
            </Button>
          )}
          <Button
            size="sm"
            autoFocus
            onClick={() => (isLast ? stopTour() : setIndex(index + 1))}
          >
            {isLast ? "Done" : "Next"}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

function shownSteps(steps: Step[]) {
  return steps.filter((step) => !step.target || target(step.target) !== null)
}

function target(name: string) {
  return document.querySelector<HTMLElement>(`[data-tour="${name}"]`)
}

function useRect(name: string | undefined) {
  const [rect, setRect] = useState<DOMRect>()
  useEffect(() => {
    if (!name) {
      setRect(undefined)
      return
    }
    const measure = () => setRect(target(name)?.getBoundingClientRect())
    measure()
    addEventListener("resize", measure)
    return () => removeEventListener("resize", measure)
  }, [name])
  return rect
}
