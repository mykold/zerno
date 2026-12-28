// What was done to a picture, and how it is drawn. All sizes and places are in
// the pixels of the picture, after its turns

export type PictureKind = "photo" | "sticker"

export interface Point {
  x: number
  y: number
}

export interface Box extends Point {
  width: number
  height: number
}

export const PENS = ["pen", "marker", "arrow", "mosaic"] as const
export type Pen = (typeof PENS)[number]

export const TEXT_STYLES = ["outline", "box", "plain"] as const
export type TextStyle = (typeof TEXT_STYLES)[number]

export type Shape =
  "free" | "square" | "circle" | "heart" | "star" | "lasso" | "whole"

export interface Stroke {
  kind: "stroke"
  id: string
  pen: Pen
  color: string
  width: number
  points: Point[]
}

/** What lies on the picture and can be moved */
export type Thing = {
  id: string
  /** Its middle */
  x: number
  y: number
  size: number
  angle: number
} & (
  | { kind: "text"; text: string; color: string; style: TextStyle }
  | { kind: "emoji"; emoji: string }
  | { kind: "picture"; image: HTMLImageElement }
)

export interface PictureEdit {
  /** Quarters, clockwise */
  turns: number
  shape: Shape
  crop: Box
  /** What was drawn around, for `lasso` */
  lasso: Point[]
  hasBorder: boolean
  things: (Stroke | Thing)[]
}

/** The picture after its turns, and the same in large squares */
export interface TurnedPicture {
  picture: OffscreenCanvas
  mosaic: OffscreenCanvas
}

type Context = OffscreenCanvasRenderingContext2D

const MOSAIC_SQUARES = 40 /* on the longer side */
const LINE_HEIGHT = 1.15
const BORDER = 0.018
const LIGHT_COLORS = ["#ffffff", "#facc15", "#fb923c", "#4ade80"]

const TEXT_FONT = '"Rubik Variable", Twemoji, sans-serif'
const EMOJI_FONT = "Twemoji, sans-serif"

/** A canvas does not wait for a font, it draws with another one */
export async function loadFonts(): Promise<void> {
  await Promise.all([
    document.fonts.load(`800 40px ${TEXT_FONT}`, "Aя😀"),
    document.fonts.load(`40px ${EMOJI_FONT}`, "😀"),
  ])
}

function canvasOf(width: number, height: number): Context {
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(width)),
    Math.max(1, Math.round(height))
  )
  const context = canvas.getContext("2d")!
  context.imageSmoothingQuality = "high"
  return context
}

// MARK: The start

export function turnPicture(bitmap: ImageBitmap, turns: number): TurnedPicture {
  const isOnSide = turns % 2 === 1
  const width = isOnSide ? bitmap.height : bitmap.width
  const height = isOnSide ? bitmap.width : bitmap.height

  const turned = canvasOf(width, height)
  turned.translate(width / 2, height / 2)
  turned.rotate((turns * Math.PI) / 2)
  turned.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2)

  const square = Math.max(width, height) / MOSAIC_SQUARES
  const small = canvasOf(width / square, height / square)
  small.drawImage(turned.canvas, 0, 0, small.canvas.width, small.canvas.height)
  const mosaic = canvasOf(width, height)
  mosaic.imageSmoothingEnabled = false
  mosaic.drawImage(small.canvas, 0, 0, width, height)

  return { picture: turned.canvas, mosaic: mosaic.canvas }
}

/** Cut out already, like a sticker from another app */
function isCutOut(bitmap: ImageBitmap): boolean {
  const side = 32
  const context = canvasOf(side, side)
  context.drawImage(bitmap, 0, 0, side, side)
  const { data } = context.getImageData(0, 0, side, side)
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 128) return true
  }
  return false
}

export function startEdit(bitmap: ImageBitmap, kind: PictureKind): PictureEdit {
  const { width, height } = bitmap
  const whole = { x: 0, y: 0, width, height }
  const edit: PictureEdit = {
    turns: 0,
    shape: "free",
    crop: whole,
    lasso: [],
    hasBorder: false,
    things: [],
  }
  if (kind === "photo") return edit
  if (isCutOut(bitmap)) return { ...edit, shape: "whole" }
  return { ...edit, shape: "circle", crop: squareIn(whole), hasBorder: true }
}

/** The largest square in the middle of `box` */
export function squareIn(box: Box): Box {
  const side = Math.min(box.width, box.height)
  return {
    x: box.x + (box.width - side) / 2,
    y: box.y + (box.height - side) / 2,
    width: side,
    height: side,
  }
}

/** `edit` for the picture turned once more, `height` is from before it */
export function turnEdit(edit: PictureEdit, height: number): PictureEdit {
  const turn = ({ x, y }: Point): Point => ({ x: height - y, y: x })
  const { crop } = edit
  return {
    ...edit,
    turns: (edit.turns + 1) % 4,
    crop: {
      x: height - crop.y - crop.height,
      y: crop.x,
      width: crop.height,
      height: crop.width,
    },
    lasso: edit.lasso.map(turn),
    things: edit.things.map((thing) => {
      if (thing.kind === "stroke") {
        return { ...thing, points: thing.points.map(turn) }
      }
      return { ...thing, ...turn(thing), angle: thing.angle + Math.PI / 2 }
    }),
  }
}

// MARK: Places

/** The part that stays */
export function cropOf(edit: PictureEdit, picture: OffscreenCanvas): Box {
  const { shape, lasso } = edit
  const whole = { x: 0, y: 0, width: picture.width, height: picture.height }
  if (shape === "whole") return whole
  if (shape !== "lasso") return edit.crop
  if (lasso.length === 0) return whole

  const edge = { left: Infinity, top: Infinity, right: 0, bottom: 0 }
  for (const { x, y } of lasso) {
    edge.left = Math.min(edge.left, x)
    edge.top = Math.min(edge.top, y)
    edge.right = Math.max(edge.right, x)
    edge.bottom = Math.max(edge.bottom, y)
  }
  return {
    x: edge.left,
    y: edge.top,
    width: edge.right - edge.left,
    height: edge.bottom - edge.top,
  }
}

/** All that is drawn: on a sticker, things reach over the edge */
export function outputOf(
  edit: PictureEdit,
  picture: OffscreenCanvas,
  kind: PictureKind
): Box {
  const crop = cropOf(edit, picture)
  if (kind === "photo") return crop

  let left = crop.x
  let top = crop.y
  let right = crop.x + crop.width
  let bottom = crop.y + crop.height
  for (const thing of edit.things) {
    if (thing.kind === "stroke") continue
    const { width, height } = sizeOf(thing)
    const sin = Math.abs(Math.sin(thing.angle))
    const cos = Math.abs(Math.cos(thing.angle))
    const halfWidth = (width * cos + height * sin) / 2
    const halfHeight = (width * sin + height * cos) / 2
    left = Math.min(left, thing.x - halfWidth)
    top = Math.min(top, thing.y - halfHeight)
    right = Math.max(right, thing.x + halfWidth)
    bottom = Math.max(bottom, thing.y + halfHeight)
  }

  let space = 0
  if (edit.hasBorder) space = Math.max(right - left, bottom - top) * 0.04
  return {
    x: left - space,
    y: top - space,
    width: right - left + 2 * space,
    height: bottom - top + 2 * space,
  }
}

const measure = canvasOf(1, 1)

function fontOf(thing: Thing): string {
  if (thing.kind === "text") return `800 ${thing.size}px ${TEXT_FONT}`
  return `${thing.size}px ${EMOJI_FONT}`
}

export function sizeOf(thing: Thing): { width: number; height: number } {
  const { size } = thing
  if (thing.kind === "emoji") return { width: size * 1.2, height: size * 1.2 }
  if (thing.kind === "picture") {
    const { naturalWidth, naturalHeight } = thing.image
    const scale = size / Math.max(naturalWidth, naturalHeight)
    return { width: naturalWidth * scale, height: naturalHeight * scale }
  }
  measure.font = fontOf(thing)
  const { width } = measure.measureText(thing.text || PLACEHOLDER)
  return { width: width + size * 0.5, height: size * (LINE_HEIGHT + 0.15) }
}

/** `point` as `thing` sees it, from its middle */
export function pointIn(thing: Thing, point: Point): Point {
  const x = point.x - thing.x
  const y = point.y - thing.y
  const sin = Math.sin(-thing.angle)
  const cos = Math.cos(-thing.angle)
  return { x: x * cos - y * sin, y: x * sin + y * cos }
}

/** The topmost one under `point`, `slack` makes small ones easier to hit */
export function thingAt(
  edit: PictureEdit,
  point: Point,
  slack: number
): Thing | undefined {
  for (const thing of [...edit.things].reverse()) {
    if (thing.kind === "stroke") continue
    const { width, height } = sizeOf(thing)
    const { x, y } = pointIn(thing, point)
    if (Math.abs(x) > width / 2 + slack) continue
    if (Math.abs(y) > height / 2 + slack) continue
    return thing
  }
  return undefined
}

// MARK: Shapes

const HEART =
  "M.5 .97C.2 .74 0 .54 0 .31 0 .13 .13 .03 .27 .03 .38 .03 .46 .09 .5 .18 .54 .09 .62 .03 .73 .03 .87 .03 1 .13 1 .31 1 .54 .8 .74 .5 .97Z"

function starPath(): string {
  let path = ""
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? 0.53 : 0.29
    const angle = (i * Math.PI) / 5 - Math.PI / 2
    const x = 0.5 + radius * Math.cos(angle)
    const y = 0.54 + radius * Math.sin(angle)
    path += `${i === 0 ? "M" : "L"}${x} ${y}`
  }
  return path + "Z"
}
const STAR = starPath()

export function shapePath(
  edit: PictureEdit,
  picture: OffscreenCanvas,
  kind: PictureKind
): Path2D {
  const { shape, lasso } = edit
  const { x, y, width, height } = cropOf(edit, picture)
  const path = new Path2D()
  if (shape === "lasso" && lasso.length > 0) {
    for (const point of lasso) path.lineTo(point.x, point.y)
    path.closePath()
  } else if (shape === "heart" || shape === "star") {
    const unit = new Path2D(shape === "heart" ? HEART : STAR)
    path.addPath(unit, { a: width, d: height, e: x, f: y })
  } else if (shape === "circle") {
    const radius = width / 2
    path.arc(x + radius, y + radius, radius, 0, 2 * Math.PI)
  } else if (shape === "square" && kind === "sticker") {
    path.roundRect(x, y, width, height, width * 0.1)
  } else {
    path.rect(x, y, width, height)
  }
  return path
}

// MARK: Drawing

const PLACEHOLDER = "Text"

interface View {
  /** The part of the picture that fills the canvas */
  box: Box
  scale: number
}

function look(context: Context, { box, scale }: View) {
  context.setTransform(scale, 0, 0, scale, -box.x * scale, -box.y * scale)
}

function drawStroke(context: Context, stroke: Stroke) {
  const { points, width } = stroke
  context.lineCap = "round"
  context.lineJoin = "round"
  context.lineWidth = width
  context.strokeStyle = stroke.color
  context.beginPath()

  if (stroke.pen === "arrow") {
    const from = points[0]
    const to = points.at(-1)!
    const angle = Math.atan2(to.y - from.y, to.x - from.x)
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    const head = Math.min(width * 4, length / 2)
    context.moveTo(from.x, from.y)
    context.lineTo(to.x, to.y)
    for (const side of [-0.6, 0.6]) {
      context.moveTo(to.x, to.y)
      context.lineTo(
        to.x - head * Math.cos(angle + side),
        to.y - head * Math.sin(angle + side)
      )
    }
    context.stroke()
    return
  }

  context.moveTo(points[0].x, points[0].y)
  // Through the middles, so a quick line has no corners
  for (let i = 1; i < points.length - 1; i++) {
    const { x, y } = points[i]
    const next = points[i + 1]
    context.quadraticCurveTo(x, y, (x + next.x) / 2, (y + next.y) / 2)
  }
  const last = points.at(-1)!
  context.lineTo(last.x, last.y)
  context.stroke()
}

function drawThing(context: Context, thing: Thing) {
  const { width, height } = sizeOf(thing)
  context.save()
  context.translate(thing.x, thing.y)
  context.rotate(thing.angle)

  if (thing.kind === "picture") {
    context.drawImage(thing.image, -width / 2, -height / 2, width, height)
    context.restore()
    return
  }

  context.font = fontOf(thing)
  context.textAlign = "center"
  context.textBaseline = "alphabetic"
  if (thing.kind === "emoji") {
    // Fonts disagree about the middle of an emoji
    const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } =
      context.measureText(thing.emoji)
    context.fillStyle = "#000"
    context.fillText(thing.emoji, 0, (up - down) / 2)
    context.restore()
    return
  }

  const { size, color, style } = thing
  const contrast = LIGHT_COLORS.includes(color) ? "#111111" : "#ffffff"
  const text = thing.text || PLACEHOLDER
  const baseline = size * 0.35
  if (!thing.text) context.globalAlpha = 0.5
  context.fillStyle = color
  if (style === "box") {
    context.beginPath()
    context.roundRect(-width / 2, -height / 2, width, height, size * 0.25)
    context.fill()
    context.fillStyle = contrast
  }
  if (style === "outline") {
    context.lineJoin = "round"
    context.lineWidth = size * 0.2
    context.strokeStyle = contrast
    context.strokeText(text, 0, baseline)
  }
  context.fillText(text, 0, baseline)
  context.restore()
}

function drawPicture(context: Context, view: View, from: TurnedPicture) {
  look(context, view)
  context.drawImage(from.picture, 0, 0)
}

function drawMosaic(
  context: Context,
  view: View,
  from: TurnedPicture,
  strokes: PictureEdit["things"]
) {
  const hidden = strokes.filter(
    (thing) => thing.kind === "stroke" && thing.pen === "mosaic"
  )
  if (hidden.length === 0) return

  const layer = canvasOf(context.canvas.width, context.canvas.height)
  look(layer, view)
  for (const stroke of hidden) drawStroke(layer, stroke as Stroke)
  layer.globalCompositeOperation = "source-in"
  layer.drawImage(from.mosaic, 0, 0)
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.drawImage(layer.canvas, 0, 0)
}

function drawThings(
  context: Context,
  view: View,
  things: PictureEdit["things"]
) {
  look(context, view)
  for (const thing of things) {
    if (thing.kind !== "stroke") {
      drawThing(context, thing)
      continue
    }
    if (thing.pen === "mosaic") continue
    if (thing.pen === "marker") context.globalAlpha = 0.45
    drawStroke(context, thing)
    context.globalAlpha = 1
  }
}

/** A white line around everything, whatever its form is */
function withBorder(drawn: OffscreenCanvas, longSide: number): OffscreenCanvas {
  const { width, height } = drawn
  const line = longSide * BORDER
  const silhouette = canvasOf(width, height)
  for (let i = 0; i < 32; i++) {
    const angle = (i * Math.PI) / 16
    silhouette.drawImage(drawn, line * Math.cos(angle), line * Math.sin(angle))
  }
  silhouette.globalCompositeOperation = "source-in"
  silhouette.fillStyle = "#ffffff"
  silhouette.fillRect(0, 0, width, height)

  const result = canvasOf(width, height)
  result.shadowColor = "rgb(0 0 0 / 0.35)"
  result.shadowBlur = line * 0.6
  result.drawImage(silhouette.canvas, 0, 0)
  result.shadowColor = "transparent"
  result.drawImage(drawn, 0, 0)
  return result.canvas
}

/** The part `box` of the result, `scale` pixels for one of the picture */
export function drawEdit(
  edit: PictureEdit,
  from: TurnedPicture,
  kind: PictureKind,
  view: View
): OffscreenCanvas {
  const { box, scale } = view
  const context = canvasOf(box.width * scale, box.height * scale)
  drawPicture(context, view, from)
  drawMosaic(context, view, from, edit.things)
  if (kind === "photo") {
    drawThings(context, view, edit.things)
    return context.canvas
  }

  look(context, view)
  context.globalCompositeOperation = "destination-in"
  context.fill(shapePath(edit, from.picture, kind))
  context.globalCompositeOperation = "source-over"
  drawThings(context, view, edit.things)
  if (!edit.hasBorder) return context.canvas
  return withBorder(context.canvas, Math.max(box.width, box.height) * scale)
}

/** Everything, also what will be cut off */
export function drawUncut(
  edit: PictureEdit,
  from: TurnedPicture,
  view: View
): OffscreenCanvas {
  const { box, scale } = view
  const context = canvasOf(box.width * scale, box.height * scale)
  drawPicture(context, view, from)
  drawMosaic(context, view, from, edit.things)
  drawThings(context, view, edit.things)
  return context.canvas
}

const MAX_STICKER_SIDE = 512

/** The finished picture */
export function finishEdit(
  edit: PictureEdit,
  from: TurnedPicture,
  kind: PictureKind
): OffscreenCanvas {
  const box = outputOf(edit, from.picture, kind)
  let scale = 1
  if (kind === "sticker") {
    scale = Math.min(1, MAX_STICKER_SIDE / Math.max(box.width, box.height))
  }
  return drawEdit(edit, from, kind, { box, scale })
}
