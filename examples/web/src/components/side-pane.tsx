import { Suspense, useState } from "react"
import { cn } from "cn"

const MIN_WIDTH = 320
const MIN_CHAT_WIDTH = 352
const STEP = 32

export interface SidePaneProps {
  label: string
  /** In pixels, when the pane is next to the chat */
  width: number
  onResize: (width: number) => void
  /** Over the chat on any screen */
  isWide?: boolean
  children: React.ReactNode
}

/** Something about the channel next to its chat, or over it on a small screen */
export function SidePane({
  label,
  width,
  onResize,
  isWide,
  children,
}: SidePaneProps) {
  const [current, setCurrent] = useState(width)

  return (
    <aside
      aria-label={label}
      style={{ "--pane-width": `${current}px` } as React.CSSProperties}
      className={cn(
        "absolute inset-0 z-20 flex min-w-0 flex-col bg-background",
        !isWide &&
          "@3xl/channel:relative @3xl/channel:inset-auto @3xl/channel:w-(--pane-width) @3xl/channel:max-w-[calc(100%-352px)] @3xl/channel:shrink-0 @3xl/channel:border-l"
      )}
    >
      {!isWide && (
        <ResizeHandle
          label={`Width of the ${label.toLowerCase()}`}
          width={current}
          setWidth={setCurrent}
          onResize={onResize}
        />
      )}
      <Suspense fallback={null}>{children}</Suspense>
    </aside>
  )
}

// MARK: ResizeHandle

interface ResizeHandleProps {
  label: string
  width: number
  setWidth: (width: number) => void
  /** Once it is over */
  onResize: (width: number) => void
}

function ResizeHandle({ label, width, setWidth, onResize }: ResizeHandleProps) {
  const resize = (handle: HTMLElement, next: number) => {
    const { clientWidth } = handle.closest("aside")!.parentElement!
    const most = clientWidth - MIN_CHAT_WIDTH
    const width = Math.round(Math.max(MIN_WIDTH, Math.min(next, most)))
    setWidth(width)
    return width
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const handle = e.currentTarget
    handle.setPointerCapture(e.pointerId)
    const { right } = handle.closest("aside")!.getBoundingClientRect()
    let last = width
    const onMove = (e: PointerEvent) => {
      last = resize(handle, right - e.clientX)
    }
    const onEnd = () => {
      handle.removeEventListener("pointermove", onMove)
      onResize(last)
    }
    handle.addEventListener("pointermove", onMove)
    handle.addEventListener("lostpointercapture", onEnd, { once: true })
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let step = 0
    if (e.key === "ArrowLeft") step = STEP
    if (e.key === "ArrowRight") step = -STEP
    if (step === 0) return
    e.preventDefault()
    onResize(resize(e.currentTarget, width + step))
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={MIN_WIDTH}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className="absolute inset-y-0 -left-1.5 z-10 hidden w-3 cursor-col-resize touch-none outline-none after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:transition-colors hover:after:bg-ring focus-visible:after:bg-ring active:after:bg-ring @3xl/channel:block"
    />
  )
}
