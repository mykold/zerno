import { useEffect, useState } from "react"
import {
  CheckIcon,
  ChevronRightIcon,
  MousePointerClickIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
} from "@/components/ui/popover"
import { BASICS, TOPICS, type Step, type Topic } from "@/components/tour-topics"
import { closeSettings, openSettings } from "@/hooks/use-settings-dialog"
import { stopTour, useTour } from "@/hooks/use-tour"
import { cn } from "cn"

// The app renders after onboarding
const FIRST_START_MS = 600

/** Shows where things are, and opens the settings where they are there */
export function Tour() {
  const start = useTour()
  if (!start) return null
  return <TourRun isFirst={start === "basics"} />
}

function TourRun({ isFirst }: { isFirst: boolean }) {
  const [isWaiting, setIsWaiting] = useState(isFirst)
  const [steps, setSteps] = useState<Step[]>()
  const [seen, setSeen] = useState<string[]>([])

  const pick = (topic: Topic) => {
    setSteps(visibleSteps(topic))
    setSeen((seen) => [...seen, topic.title])
  }

  useEffect(() => {
    if (!isFirst) return
    const timer = setTimeout(() => {
      setIsWaiting(false)
      setSteps(visibleSteps(BASICS))
      setSeen([BASICS.title])
    }, FIRST_START_MS)
    return () => clearTimeout(timer)
  }, [isFirst])

  if (isWaiting) return null
  if (steps?.length) {
    return <TourSteps steps={steps} onDone={() => setSteps(undefined)} />
  }
  return <TourTopics seen={seen} onPick={pick} />
}

/** Without those whose control is not on screen; the settings will open */
function visibleSteps(topic: Topic) {
  return topic.steps.filter(
    (step) => !step.target || step.tab || findTarget(step.target)
  )
}

function findTarget(name: string) {
  return document.querySelector<HTMLElement>(`[data-tour="${name}"]`)
}

// MARK: TourTopics

interface TourTopicsProps {
  seen: string[]
  onPick: (topic: Topic) => void
}

function TourTopics({ seen, onPick }: TourTopicsProps) {
  useEffect(closeSettings, [])

  return (
    <TourCard title="What to look at?" text="Pick a topic, or finish here.">
      <div className="-mx-1 flex flex-col">
        {TOPICS.map((topic) => {
          // Nothing of it is on screen, as messages without a channel
          if (!visibleSteps(topic).some((step) => step.target)) return null
          const isSeen = seen.includes(topic.title)
          const Mark = isSeen ? CheckIcon : ChevronRightIcon
          return (
            <Button
              key={topic.title}
              variant="ghost"
              className="justify-start gap-2 px-2 font-normal"
              onClick={() => onPick(topic)}
            >
              <topic.icon className="text-muted-foreground" />
              {topic.title}
              {isSeen && <span className="sr-only">, seen</span>}
              <Mark className="ml-auto text-muted-foreground" />
            </Button>
          )
        })}
      </div>
      <Button size="sm" className="self-end" autoFocus onClick={stopTour}>
        Done
      </Button>
    </TourCard>
  )
}

// MARK: TourSteps

function TourSteps({ steps, onDone }: { steps: Step[]; onDone: () => void }) {
  const [index, setIndex] = useState(0)
  const step = steps[index]
  const isLast = index === steps.length - 1

  useEffect(() => {
    if (step.tab) openSettings(step.tab)
    else closeSettings()
  }, [step])

  const next = () => {
    if (isLast) onDone()
    else setIndex(index + 1)
  }

  return (
    <TourCard {...step} onPress={step.isPressed ? next : undefined}>
      <div className="flex items-center gap-2">
        <span className="mr-auto text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          {index + 1} of {steps.length}
        </span>
        <Button variant="ghost" size="sm" onClick={stopTour}>
          Skip
        </Button>
        {index > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIndex(index - 1)}
          >
            Back
          </Button>
        )}
        {/* A new one each time, so it takes the focus back */}
        <Button key={index} size="sm" autoFocus onClick={next}>
          Next
        </Button>
      </div>
    </TourCard>
  )
}

// MARK: TourCard

interface TourCardProps {
  target?: string
  title: string
  text: string
  /** The target has to be pressed */
  onPress?: () => void
  children: React.ReactNode
}

function TourCard({ target, title, text, onPress, children }: TourCardProps) {
  const { rect, isCovered } = useTarget(target)

  useEffect(() => {
    if (!target || !onPress) return
    const element = findTarget(target)
    element?.addEventListener("click", onPress)
    return () => element?.removeEventListener("click", onPress)
  })

  if (isCovered) return null

  // Around the target, or nothing left undimmed in the middle of the screen
  let box = { top: innerHeight / 4, left: innerWidth / 2, width: 0, height: 0 }
  if (rect) {
    box = {
      top: rect.top - 4,
      left: rect.left - 4,
      width: rect.width + 8,
      height: rect.height + 8,
    }
  }

  return (
    <Popover open onOpenChange={(open) => !open && stopTour()}>
      <PopoverAnchor asChild>
        <div
          aria-hidden
          className={cn(
            "pointer-events-none fixed z-60 rounded-lg shadow-[0_0_0_9999px_rgb(0_0_0/0.6)] transition-all duration-200 motion-reduce:transition-none",
            rect && "outline-2 outline-primary"
          )}
          style={box}
        >
          {onPress && rect && (
            <MousePointerClickIcon className="absolute -right-2 -bottom-1 size-7 fill-primary-foreground text-primary motion-safe:animate-bounce" />
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent
        data-tour="card"
        aria-label={title}
        side="bottom"
        sideOffset={12}
        align={rect ? "start" : "center"}
        collisionPadding={12}
        className="z-60 w-72"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <PopoverHeader aria-live="polite">
          <PopoverTitle>{title}</PopoverTitle>
          <PopoverDescription>{text}</PopoverDescription>
        </PopoverHeader>
        {children}
      </PopoverContent>
    </Popover>
  )
}

const OTHER_WINDOWS =
  '[data-slot="dialog-content"]:not([data-tour]), [data-slot="popover-content"]:not([data-tour])'

/**
 * Where the target is, followed on every frame: the settings open, scroll and
 * move. Covered while something the person opened is in front.
 */
function useTarget(name: string | undefined) {
  const [state, setState] = useState<{ rect?: DOMRect; isCovered: boolean }>({
    isCovered: false,
  })

  useEffect(() => {
    let isShown = false
    let frame = requestAnimationFrame(function follow() {
      frame = requestAnimationFrame(follow)
      const target = name ? findTarget(name) : null
      if (target && !isShown) target.scrollIntoView({ block: "nearest" })
      isShown = target !== null
      // Stays where it was until the settings open
      if (name && !target) return

      const rect = target?.getBoundingClientRect()
      const isCovered = document.querySelector(OTHER_WINDOWS) !== null
      setState((state) => {
        const isSame =
          state.isCovered === isCovered &&
          JSON.stringify(state.rect) === JSON.stringify(rect)
        return isSame ? state : { rect, isCovered }
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [name])

  return state
}
