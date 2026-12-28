import { useEffect, useRef, useState } from "react"

import { useSize } from "@/hooks/browser"
import {
  cropOf,
  drawEdit,
  drawUncut,
  outputOf,
  pointIn,
  shapePath,
  sizeOf,
  thingAt,
  type Box,
  type Pen,
  type PictureEdit,
  type PictureKind,
  type Point,
  type Stroke,
  type Thing,
  type TurnedPicture,
} from "@/lib/picture-edit"
import { cn } from "cn"

export type Tool = "crop" | "draw" | "text" | "emoji"

export interface Brush {
  pen: Pen
  color: string
  /** Percent of the longer side of what is seen */
  width: number
}

export interface StageProps {
  kind: PictureKind
  edit: PictureEdit
  from: TurnedPicture
  tool: Tool
  brush: Brush
  picked: Thing | undefined
  onPick: (thing: Thing | undefined) => void
  onCommit: (edit: PictureEdit) => void
  onAdjust: (edit: PictureEdit) => void
  onDelete: () => void
}

const SPACE = 24 /* px, around the picture, for the handles */
const HANDLE = 9 /* px */
const REACH = 24 /* px, how close to a handle a finger has to be */
const PEN_WIDTHS: Record<Pen, number> = {
  pen: 1,
  marker: 2.5,
  arrow: 1,
  mosaic: 4,
}

type Drag =
  | { type: "stroke"; stroke: Stroke }
  | { type: "lasso"; points: Point[] }
  | { type: "crop"; from: Point }
  | { type: "corner"; opposite: Point }
  | { type: "move"; thing: Thing; from: Point }
  | { type: "turn"; thing: Thing; from: Point }
  | { type: "pinch"; thing: Thing; ids: number[]; from: Point[] }

interface Gesture {
  drag: Drag
  /** All is counted from it, not from the step before */
  edit: PictureEdit
  isStarted: boolean
}

/** The picture and everything that is done right on it */
export function Stage({
  kind,
  edit,
  from,
  tool,
  brush,
  picked,
  onPick,
  onCommit,
  onAdjust,
  onDelete,
}: StageProps) {
  const { ref, width, height } = useSize<HTMLDivElement>()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gesture = useRef<Gesture>(undefined)
  const pointers = useRef(new Map<number, Point>())
  // It must not grow under the finger that moves a thing over the edge
  const [heldBox, setHeldBox] = useState<Box>()
  const [lassoLine, setLassoLine] = useState<Point[]>()

  const { picture } = from
  const isCropping = tool === "crop"
  let box = outputOf(edit, picture, kind)
  if (isCropping) {
    box = { x: 0, y: 0, width: picture.width, height: picture.height }
  }
  if (heldBox) box = heldBox
  const scale = Math.max(
    Math.min(
      (width - 2 * SPACE) / box.width,
      (height - 2 * SPACE) / box.height
    ),
    0.001
  )
  const left = (width - box.width * scale) / 2
  const top = (height - box.height * scale) / 2

  // MARK: Drawing

  useEffect(() => {
    const canvas = canvasRef.current!
    if (width === 0) return
    const density = window.devicePixelRatio
    canvas.width = width * density
    canvas.height = height * density
    const context = canvas.getContext("2d")!

    const view = { box, scale: scale * density }
    const drawn = isCropping
      ? drawUncut(edit, from, view)
      : drawEdit(edit, from, kind, view)
    context.drawImage(drawn, left * density, top * density)

    const zoom = scale * density
    context.setTransform(
      zoom,
      0,
      0,
      zoom,
      (left - box.x * scale) * density,
      (top - box.y * scale) * density
    )
    if (lassoLine) drawLine(context, lassoLine, scale)
    else if (isCropping) drawCrop(context, { kind, edit, from, scale })
    else if (picked) drawFrame(context, picked, scale)
  })

  // MARK: Pointers

  const pointOf = (e: React.PointerEvent): Point => {
    const { left: x, top: y } = canvasRef.current!.getBoundingClientRect()
    return {
      x: (e.clientX - x - left) / scale + box.x,
      y: (e.clientY - y - top) / scale + box.y,
    }
  }
  const isNear = (a: Point, b: Point) =>
    Math.hypot(a.x - b.x, a.y - b.y) < REACH / scale

  const start = (drag: Drag) => {
    gesture.current = { drag, edit, isStarted: false }
    setHeldBox(box)
  }

  const change = (next: PictureEdit) => {
    const { isStarted } = gesture.current!
    gesture.current!.isStarted = true
    if (isStarted) onAdjust(next)
    else onCommit(next)
  }

  const startCrop = (point: Point) => {
    if (edit.shape === "whole") return
    if (edit.shape === "lasso") {
      start({ type: "lasso", points: [point] })
      return
    }
    const { crop } = edit
    const corners = cornersOf(crop)
    const index = corners.findIndex((corner) => isNear(corner, point))
    if (index >= 0) {
      start({ type: "corner", opposite: corners[(index + 2) % 4] })
      return
    }
    const x = point.x - crop.x
    const y = point.y - crop.y
    if (x < 0 || y < 0 || x > crop.width || y > crop.height) return
    start({ type: "crop", from: point })
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const point = pointOf(e)
    pointers.current.set(e.pointerId, point)

    // The second finger turns and resizes what the first one holds
    if (pointers.current.size === 2 && picked && tool !== "draw") {
      const ids = [...pointers.current.keys()]
      const from = [...pointers.current.values()]
      const isStarted = gesture.current?.isStarted ?? false
      start({ type: "pinch", thing: picked, ids, from })
      gesture.current!.isStarted = isStarted
      return
    }
    if (pointers.current.size > 1) return

    if (isCropping) {
      startCrop(point)
      return
    }
    if (tool === "draw") {
      const { pen, color, width } = brush
      const side = Math.max(box.width, box.height)
      const stroke: Stroke = {
        kind: "stroke",
        id: crypto.randomUUID(),
        pen,
        color,
        width: (width / 100) * side * PEN_WIDTHS[pen],
        points: [point],
      }
      start({ type: "stroke", stroke })
      if (pen !== "arrow") {
        change({ ...edit, things: [...edit.things, stroke] })
      }
      return
    }

    if (picked && isNear(handleOf(picked), point)) {
      start({ type: "turn", thing: picked, from: point })
      return
    }
    const thing = thingAt(edit, point, 6 / scale)
    onPick(thing)
    if (thing) start({ type: "move", thing, from: point })
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    const point = pointOf(e)
    pointers.current.set(e.pointerId, point)
    if (!gesture.current) return
    const { drag, edit: before } = gesture.current

    switch (drag.type) {
      case "stroke": {
        if (drag.stroke.pen === "arrow") {
          const from = drag.stroke.points[0]
          if (Math.hypot(point.x - from.x, point.y - from.y) * scale < 4) return
          drag.stroke = { ...drag.stroke, points: [from, point] }
        } else {
          const points = [...drag.stroke.points, point]
          drag.stroke = { ...drag.stroke, points }
        }
        change({ ...before, things: [...before.things, drag.stroke] })
        break
      }
      case "lasso":
        drag.points = [...drag.points, inside(point, picture)]
        setLassoLine(drag.points)
        break
      case "crop": {
        const { crop } = before
        const x = crop.x + point.x - drag.from.x
        const y = crop.y + point.y - drag.from.y
        change({ ...before, crop: placed({ ...crop, x, y }, picture) })
        break
      }
      case "corner": {
        const crop = stretched(
          drag.opposite,
          inside(point, picture),
          picture,
          before.shape !== "free"
        )
        change({ ...before, crop })
        break
      }
      case "move": {
        const x = drag.thing.x + point.x - drag.from.x
        const y = drag.thing.y + point.y - drag.from.y
        change(replaced(before, { ...drag.thing, x, y }))
        break
      }
      case "turn": {
        const middle = drag.thing
        const thing = turned(drag.thing, [middle, drag.from], [middle, point])
        change(replaced(before, thing))
        break
      }
      case "pinch": {
        const [a, b] = drag.ids.map((id) => pointers.current.get(id)!)
        const thing = turned(drag.thing, drag.from, [a, b])
        thing.x += (a.x + b.x - drag.from[0].x - drag.from[1].x) / 2
        thing.y += (a.y + b.y - drag.from[0].y - drag.from[1].y) / 2
        change(replaced(before, thing))
        break
      }
    }
  }

  const onPointerEnd = (e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return
    const drag = gesture.current?.drag
    gesture.current = undefined
    setHeldBox(undefined)
    if (drag?.type !== "lasso") return
    setLassoLine(undefined)
    if (drag.points.length > 5) onCommit({ ...edit, lasso: drag.points })
  }

  // MARK: Keys

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = Math.max(box.width, box.height) / 100
    const by = { x: 0, y: 0, zoom: 1, angle: 0 }
    switch (e.key) {
      case "ArrowLeft":
        by.x = -step
        break
      case "ArrowRight":
        by.x = step
        break
      case "ArrowUp":
        by.y = -step
        break
      case "ArrowDown":
        by.y = step
        break
      case "+":
      case "=":
        by.zoom = 1.1
        break
      case "-":
        by.zoom = 1 / 1.1
        break
      case "[":
        by.angle = -Math.PI / 36
        break
      case "]":
        by.angle = Math.PI / 36
        break
      case "Enter":
        pickNext()
        return
      case "Delete":
      case "Backspace":
        if (picked) onDelete()
        return
      default:
        return
    }
    e.preventDefault()

    if (picked && !isCropping) {
      const { x, y, size, angle } = picked
      onCommit(
        replaced(edit, {
          ...picked,
          x: x + by.x,
          y: y + by.y,
          size: size * by.zoom,
          angle: angle + by.angle,
        })
      )
      return
    }
    if (!isCropping || edit.shape === "whole" || edit.shape === "lasso") return
    const { crop } = edit
    const zoom = Math.min(
      by.zoom,
      picture.width / crop.width,
      picture.height / crop.height
    )
    const next = {
      x: crop.x + by.x - (crop.width * (zoom - 1)) / 2,
      y: crop.y + by.y - (crop.height * (zoom - 1)) / 2,
      width: crop.width * zoom,
      height: crop.height * zoom,
    }
    onCommit({ ...edit, crop: placed(next, picture) })
  }

  const pickNext = () => {
    const things = edit.things.filter((thing) => thing.kind !== "stroke")
    const index = things.findIndex(({ id }) => id === picked?.id)
    onPick(things[(index + 1) % things.length])
  }

  const isSeeThrough = kind === "sticker" && !isCropping
  return (
    <div
      ref={ref}
      className={cn(
        "relative min-h-0 flex-1",
        isSeeThrough &&
          "bg-[repeating-conic-gradient(var(--color-neutral-800)_0_25%,transparent_0_50%)] bg-size-[24px_24px]"
      )}
    >
      <canvas
        ref={canvasRef}
        role="group"
        aria-label="Picture, arrow keys move, plus and minus resize, Enter picks the next"
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onKeyDown={onKeyDown}
        className={cn(
          "absolute inset-0 size-full touch-none outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          tool === "draw" || (isCropping && edit.shape === "lasso")
            ? "cursor-crosshair"
            : "cursor-move"
        )}
      />
      {isCropping && edit.shape === "lasso" && !lassoLine && (
        <p className="pointer-events-none absolute inset-x-0 bottom-1 text-center text-xs text-muted-foreground">
          Draw around what to keep
        </p>
      )}
    </div>
  )
}

// MARK: Places

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function inside({ x, y }: Point, picture: OffscreenCanvas): Point {
  return { x: clamp(x, 0, picture.width), y: clamp(y, 0, picture.height) }
}

/** `box` moved back onto the picture */
function placed(box: Box, picture: OffscreenCanvas): Box {
  return {
    ...box,
    x: clamp(box.x, 0, picture.width - box.width),
    y: clamp(box.y, 0, picture.height - box.height),
  }
}

/** From the corner that stays to `point` */
function stretched(
  corner: Point,
  point: Point,
  picture: OffscreenCanvas,
  isSquare: boolean
): Box {
  const isLeft = point.x < corner.x
  const isAbove = point.y < corner.y
  const maxWidth = isLeft ? corner.x : picture.width - corner.x
  const maxHeight = isAbove ? corner.y : picture.height - corner.y
  const min = Math.max(picture.width, picture.height) / 20

  let width = Math.abs(point.x - corner.x)
  let height = Math.abs(point.y - corner.y)
  if (isSquare) {
    width = Math.min(Math.max(width, height), maxWidth, maxHeight)
    height = width
  }
  width = clamp(width, Math.min(min, maxWidth), maxWidth)
  height = clamp(height, Math.min(min, maxHeight), maxHeight)
  if (isSquare) {
    width = Math.min(width, height)
    height = width
  }
  return {
    x: isLeft ? corner.x - width : corner.x,
    y: isAbove ? corner.y - height : corner.y,
    width,
    height,
  }
}

function cornersOf({ x, y, width, height }: Box): Point[] {
  return [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ]
}

/** The corner of a thing that turns and resizes it */
function handleOf(thing: Thing): Point {
  const { width, height } = sizeOf(thing)
  // Turned the other way around, back to the picture
  const back = { ...thing, x: 0, y: 0, angle: -thing.angle }
  const { x, y } = pointIn(back, { x: width / 2, y: height / 2 })
  return { x: thing.x + x, y: thing.y + y }
}

function replaced(edit: PictureEdit, thing: Thing): PictureEdit {
  const things = edit.things.map((old) => (old.id === thing.id ? thing : old))
  return { ...edit, things }
}

const SNAP = 0.06 /* radians */

/** `thing` after two points of it moved */
function turned(thing: Thing, before: Point[], after: Point[]): Thing {
  const angleOf = ([a, b]: Point[]) => Math.atan2(b.y - a.y, b.x - a.x)
  const lengthOf = ([a, b]: Point[]) => Math.hypot(b.x - a.x, b.y - a.y)
  let angle = thing.angle + angleOf(after) - angleOf(before)
  const straight = Math.round(angle / (Math.PI / 2)) * (Math.PI / 2)
  if (Math.abs(angle - straight) < SNAP) angle = straight
  const zoom = lengthOf(after) / Math.max(lengthOf(before), 1)
  return { ...thing, angle, size: Math.max(thing.size * zoom, 8) }
}

// MARK: Marks over the picture

function drawLine(
  context: CanvasRenderingContext2D,
  points: Point[],
  scale: number
) {
  context.beginPath()
  for (const { x, y } of points) context.lineTo(x, y)
  context.lineJoin = "round"
  context.lineWidth = 5 / scale
  context.strokeStyle = "rgb(0 0 0 / 0.5)"
  context.stroke()
  context.lineWidth = 2.5 / scale
  context.strokeStyle = "#ffffff"
  context.stroke()
}

function drawHandle(
  context: CanvasRenderingContext2D,
  { x, y }: Point,
  scale: number
) {
  context.beginPath()
  context.arc(x, y, HANDLE / scale, 0, 2 * Math.PI)
  context.fillStyle = "#ffffff"
  context.shadowColor = "rgb(0 0 0 / 0.5)"
  context.shadowBlur = 4
  context.fill()
  context.shadowColor = "transparent"
}

function drawCrop(
  context: CanvasRenderingContext2D,
  {
    kind,
    edit,
    from,
    scale,
  }: Pick<StageProps, "kind" | "edit" | "from"> & { scale: number }
) {
  const { width, height } = from.picture
  const shape = shapePath(edit, from.picture, kind)
  const dimmed = new Path2D()
  dimmed.rect(0, 0, width, height)
  dimmed.addPath(shape)
  context.fillStyle = "rgb(0 0 0 / 0.6)"
  context.fill(dimmed, "evenodd")
  context.lineWidth = 2 / scale
  context.strokeStyle = "#ffffff"
  context.stroke(shape)

  if (edit.shape === "whole" || edit.shape === "lasso") return
  for (const corner of cornersOf(cropOf(edit, from.picture))) {
    drawHandle(context, corner, scale)
  }
}

function drawFrame(
  context: CanvasRenderingContext2D,
  thing: Thing,
  scale: number
) {
  const { width, height } = sizeOf(thing)
  context.save()
  context.translate(thing.x, thing.y)
  context.rotate(thing.angle)
  context.beginPath()
  context.roundRect(-width / 2, -height / 2, width, height, 6 / scale)
  context.lineWidth = 3 / scale
  context.strokeStyle = "rgb(0 0 0 / 0.35)"
  context.stroke()
  context.lineWidth = 1.5 / scale
  context.strokeStyle = "#ffffff"
  context.stroke()
  context.restore()
  drawHandle(context, handleOf(thing), scale)
}
