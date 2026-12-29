import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { cn } from "cn"

const HUES =
  "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)"

export interface ColorPickerProps {
  label: string
  /** As `#rrggbb` */
  value: string
  /** Also while a finger or the mouse moves */
  onChange: (color: string) => void
  /** Of what opens */
  className?: string
}

export function ColorPicker({
  label,
  value,
  onChange,
  className,
}: ColorPickerProps) {
  // A gray has no hue, so the last one is kept here
  const [last, setLast] = useState(() => toHsv(value))
  const color = toHex(last) === value ? last : toHsv(value)
  // What is written, until it is a color
  const [text, setText] = useState<string>()
  const hue = toHex({ h: color.h, s: 1, v: 1 })
  const name = colorName(color)

  const change = (next: Hsv) => {
    setLast(next)
    setText(undefined)
    onChange(toHex(next))
  }

  const write = (text: string) => {
    setText(text)
    const hex = writtenHex(text)
    if (hex) onChange(hex)
  }

  return (
    <Popover onOpenChange={() => setText(undefined)}>
      <PopoverTrigger asChild>
        <Button
          aria-label={label}
          type="button"
          variant="outline"
          size="sm"
          className="gap-2 px-2 font-mono text-xs"
        >
          <span
            className="size-4 shrink-0 rounded-full border"
            style={{ backgroundColor: value }}
          />
          {value}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={8}
        className={cn("w-60 gap-3 p-3", className)}
      >
        <ColorArea
          label="Saturation and brightness"
          roleDescription="2D slider"
          valueText={name}
          x={color.s}
          y={color.v}
          thumb={value}
          background={`linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hue})`}
          className="h-32 rounded-md"
          onChange={(s, v) => change({ ...color, s, v })}
        />
        <ColorArea
          label="Hue"
          valueText={name}
          x={color.h / 359}
          y={0.5}
          thumb={hue}
          background={HUES}
          className="h-3 rounded-full"
          onChange={(x) => change({ ...color, h: x * 359 })}
        />
        <Input
          aria-label="HEX color"
          aria-invalid={text !== undefined && !writtenHex(text)}
          maxLength={7}
          value={text ?? value}
          onChange={(e) => write(e.target.value)}
          onBlur={() => setText(undefined)}
        />
      </PopoverContent>
    </Popover>
  )
}

// MARK: ColorArea

interface ColorAreaProps {
  label: string
  roleDescription?: string
  valueText: string
  /** From 0 to 1, from the left and from the bottom */
  x: number
  y: number
  thumb: string
  background: string
  className?: string
  onChange: (x: number, y: number) => void
}

function ColorArea({
  label,
  roleDescription,
  valueText,
  x,
  y,
  thumb,
  background,
  className,
  onChange,
}: ColorAreaProps) {
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    onChange(...pointerPosition(e))
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    onChange(...pointerPosition(e))
  }
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = arrowStep(e)
    if (!step) return
    e.preventDefault()
    onChange(clamp(x + step[0]), clamp(y + step[1]))
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-roledescription={roleDescription}
      aria-valuenow={Math.round(x * 100)}
      aria-valuetext={valueText}
      className={cn(
        "relative w-full cursor-pointer touch-none outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className
      )}
      style={{ background }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onKeyDown={onKeyDown}
    >
      <span
        className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-sm"
        style={{
          left: `${x * 100}%`,
          top: `${(1 - y) * 100}%`,
          backgroundColor: thumb,
        }}
      />
    </div>
  )
}

function pointerPosition(e: React.PointerEvent<HTMLElement>): [number, number] {
  const rect = e.currentTarget.getBoundingClientRect()
  const x = (e.clientX - rect.left) / rect.width
  const y = 1 - (e.clientY - rect.top) / rect.height
  return [clamp(x), clamp(y)]
}

function arrowStep(e: React.KeyboardEvent): [number, number] | undefined {
  const step = e.shiftKey ? 0.1 : 0.01
  switch (e.key) {
    case "ArrowLeft":
      return [-step, 0]
    case "ArrowRight":
      return [step, 0]
    case "ArrowUp":
      return [0, step]
    case "ArrowDown":
      return [0, -step]
  }
}

function clamp(n: number): number {
  return Math.min(1, Math.max(0, n))
}

// MARK: Colors

interface Hsv {
  h: number /* degrees */
  s: number /* 0 to 1 */
  v: number /* 0 to 1 */
}

/** The "#" can be left out */
function writtenHex(text: string): string | undefined {
  const digits = text.trim().replace("#", "").toLowerCase()
  if (/^[0-9a-f]{6}$/.test(digits)) return `#${digits}`
  return undefined
}

function toHsv(hex: string): Hsv {
  const n = parseInt(hex.slice(1), 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255

  const v = Math.max(r, g, b)
  const d = v - Math.min(r, g, b)
  let s = 0
  if (v > 0) s = d / v
  return { h: hueAngle(r, g, b, v, d), s, v }
}

function hueAngle(r: number, g: number, b: number, max: number, d: number) {
  if (d === 0) return 0
  if (max === r) return 60 * (((g - b) / d + 6) % 6)
  if (max === g) return 60 * ((b - r) / d + 2)
  return 60 * ((r - g) / d + 4)
}

function toHex({ h, s, v }: Hsv): string {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6
    const c = v - v * s * Math.max(0, Math.min(k, 4 - k, 1))
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, "0")
  }
  return `#${channel(5)}${channel(3)}${channel(1)}`
}

/** For those who cannot see it */
function colorName({ h, s, v }: Hsv): string {
  const l = v * (1 - s / 2)
  if (l < 0.08) return "black"
  if (l > 0.95) return "white"
  if (s < 0.1) return grayName(l)

  const hue = hueName(h)
  if (hue === "orange" && v < 0.65) return "brown"
  const words = [lightnessName(l), saturationName(s, v, l), hue]
  return words.filter(Boolean).join(" ")
}

function grayName(l: number): string {
  if (l < 0.3) return "dark gray"
  if (l > 0.7) return "light gray"
  return "gray"
}

const HUE_NAMES: [number, string][] = [
  [15, "red"],
  [45, "orange"],
  [65, "yellow"],
  [85, "yellow green"],
  [150, "green"],
  [185, "cyan"],
  [250, "blue"],
  [285, "purple"],
  [335, "pink"],
]

function hueName(h: number): string {
  for (const [max, name] of HUE_NAMES) {
    if (h < max) return name
  }
  return "red"
}

function lightnessName(l: number): string {
  if (l < 0.3) return "dark"
  if (l > 0.7) return "light"
  return ""
}

function saturationName(s: number, v: number, l: number): string {
  if (l > 0.7) {
    if (s < 0.35) return "pale"
    return ""
  }
  const hsl = (v - l) / Math.min(l, 1 - l)
  if (hsl < 0.35) return "grayish"
  if (s > 0.85 && v > 0.8) return "vibrant"
  return ""
}
