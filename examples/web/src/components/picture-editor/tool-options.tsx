import {
  CircleIcon,
  CropIcon,
  Grid3x3Icon,
  HeartIcon,
  HighlighterIcon,
  ImageIcon,
  LassoIcon,
  MoveUpRightIcon,
  PencilIcon,
  RotateCwSquareIcon,
  SmilePlusIcon,
  SquareIcon,
  StarIcon,
  type LucideIcon,
} from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { useAppContext } from "@/app-context"
import { EmojiPopover } from "@/components/chat/emoji-popover"
import { Emoji } from "@/components/emoji"
import { UnsentPicture } from "@/components/stickers/sticker"
import { ZERNO_STICKERS } from "@/components/stickers/zerno-stickers"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Slider } from "@/components/ui/slider"
import { useRecentEmoji } from "@/hooks/reactions"
import { useMyStickers } from "@/hooks/stickers"
import { fileUrl } from "@/lib/file-url"
import {
  PENS,
  TEXT_STYLES,
  type Pen,
  type PictureKind,
  type Shape,
  type TextStyle,
} from "@/lib/picture-edit"
import type { ZernoStickerFile } from "@/service"
import { cn } from "cn"
import { EditorButton } from "./editor-button"
import type { Brush } from "./stage"

const COLORS = {
  White: "#ffffff",
  Black: "#111111",
  Red: "#ef4444",
  Orange: "#fb923c",
  Yellow: "#facc15",
  Green: "#4ade80",
  Blue: "#3b82f6",
  Purple: "#a855f7",
}

// MARK: Shapes

const SHAPES: Record<Shape, { label: string; icon: LucideIcon }> = {
  free: { label: "Any size", icon: CropIcon },
  lasso: { label: "Cut out", icon: LassoIcon },
  circle: { label: "Circle", icon: CircleIcon },
  square: { label: "Square", icon: SquareIcon },
  heart: { label: "Heart", icon: HeartIcon },
  star: { label: "Star", icon: StarIcon },
  whole: { label: "Whole picture", icon: ImageIcon },
}

const SHAPES_OF: Record<PictureKind, Shape[]> = {
  photo: ["free", "square"],
  sticker: ["lasso", "circle", "square", "heart", "star", "whole"],
}

export interface ShapeOptionsProps {
  kind: PictureKind
  shape: Shape
  hasBorder: boolean
  onShape: (shape: Shape) => void
  onBorder: () => void
  onTurn: () => void
}

export function ShapeOptions({
  kind,
  shape,
  hasBorder,
  onShape,
  onBorder,
  onTurn,
}: ShapeOptionsProps) {
  return (
    <Row>
      {SHAPES_OF[kind].map((name) => {
        const { label, icon: Icon } = SHAPES[name]
        return (
          <EditorButton
            key={name}
            label={label}
            isOn={name === shape}
            onClick={() => onShape(name)}
          >
            <Icon />
          </EditorButton>
        )
      })}
      <span className="mx-1 h-5 w-px shrink-0 bg-border" />
      {kind === "sticker" && (
        <EditorButton label="White border" isOn={hasBorder} onClick={onBorder}>
          <span className="size-4 rounded-full border-3 border-white bg-neutral-500" />
        </EditorButton>
      )}
      <EditorButton label="Rotate" onClick={onTurn}>
        <RotateCwSquareIcon />
      </EditorButton>
    </Row>
  )
}

// MARK: Pens

const PEN_LOOKS: Record<Pen, { label: string; icon: LucideIcon }> = {
  pen: { label: "Pen", icon: PencilIcon },
  marker: { label: "Marker", icon: HighlighterIcon },
  arrow: { label: "Arrow", icon: MoveUpRightIcon },
  mosaic: { label: "Hide", icon: Grid3x3Icon },
}

export interface BrushOptionsProps {
  brush: Brush
  onChange: (brush: Brush) => void
}

export function BrushOptions({ brush, onChange }: BrushOptionsProps) {
  return (
    <>
      <Row>
        {PENS.map((pen) => {
          const { label, icon: Icon } = PEN_LOOKS[pen]
          return (
            <EditorButton
              key={pen}
              label={label}
              isOn={pen === brush.pen}
              onClick={() => onChange({ ...brush, pen })}
            >
              <Icon />
            </EditorButton>
          )
        })}
        <span className="ml-3 size-1 shrink-0 rounded-full bg-foreground" />
        <Slider
          aria-label="Size"
          min={0.4}
          max={5}
          step={0.1}
          value={[brush.width]}
          onValueChange={([width]) => onChange({ ...brush, width })}
          className="mx-1 w-24"
        />
        <span className="size-3 shrink-0 rounded-full bg-foreground" />
      </Row>
      <Colors
        color={brush.color}
        // What hides has no color
        isOff={brush.pen === "mosaic"}
        onChange={(color) => onChange({ ...brush, color })}
      />
    </>
  )
}

interface ColorsProps {
  color: string
  isOff?: boolean
  onChange: (color: string) => void
}

function Colors({ color, isOff, onChange }: ColorsProps) {
  return (
    <Row className={cn(isOff && "invisible")}>
      {Object.entries(COLORS).map(([name, value]) => (
        <button
          key={name}
          type="button"
          aria-label={name}
          aria-pressed={value === color}
          onClick={() => onChange(value)}
          className="group grid size-8 shrink-0 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            style={{ background: value }}
            className="size-5 rounded-full border border-white/25 transition-transform group-aria-pressed:scale-125 group-aria-pressed:border-2 group-aria-pressed:border-black group-aria-pressed:ring-2 group-aria-pressed:ring-white"
          />
        </button>
      ))}
    </Row>
  )
}

// MARK: Text

const STYLE_LABELS: Record<TextStyle, string> = {
  outline: "With an outline",
  box: "On a background",
  plain: "Plain",
}

export interface TextOptionsProps {
  inputRef: React.Ref<HTMLInputElement>
  text: string
  color: string
  style: TextStyle
  onText: (text: string) => void
  onColor: (color: string) => void
  onStyle: (style: TextStyle) => void
  /** The text is ready */
  onEnter: () => void
}

export function TextOptions({
  inputRef,
  text,
  color,
  style,
  onText,
  onColor,
  onStyle,
  onEnter,
}: TextOptionsProps) {
  return (
    <>
      <Row>
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) onEnter()
          }}
          placeholder="Text"
          aria-label="Text"
          autoComplete="off"
          data-emoji-codes
          className="h-8 w-40 min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring md:text-sm"
        />
        {TEXT_STYLES.map((name) => (
          <EditorButton
            key={name}
            label={STYLE_LABELS[name]}
            isOn={name === style}
            onClick={() => onStyle(name)}
          >
            <span
              className={cn(
                "text-base leading-none font-extrabold",
                name === "outline" &&
                  "text-black [-webkit-text-stroke:3px_white] [paint-order:stroke_fill]",
                name === "box" && "rounded bg-white px-1 py-0.5 text-black"
              )}
            >
              A
            </span>
          </EditorButton>
        ))}
      </Row>
      <Colors color={color} onChange={onColor} />
    </>
  )
}

// MARK: Emoji

const USUAL_EMOJI = [..."😂😍😎🥳😭😡🤔👀🔥👍🎉👑"] as const
const EMOJI_SHOWN = 12

export interface EmojiOptionsProps {
  onEmoji: (emoji: string) => void
  onPicture: (image: HTMLImageElement) => void
}

export function EmojiOptions({ onEmoji, onPicture }: EmojiOptionsProps) {
  const [recent, rememberEmoji] = useRecentEmoji()
  // Read once, so they do not move under the finger
  const [shown] = useState(() =>
    [...new Set([...recent, ...USUAL_EMOJI])].slice(0, EMOJI_SHOWN)
  )

  return (
    <div className="flex max-w-full items-center px-2">
      <div className="scrollbar-none flex min-w-0 overflow-x-auto">
        {shown.map((emoji) => (
          <button
            key={emoji}
            type="button"
            aria-label={`Add ${emoji}`}
            onClick={() => {
              rememberEmoji(emoji)
              onEmoji(emoji)
            }}
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <Emoji emoji={emoji} className="text-[1.6rem]" />
          </button>
        ))}
      </div>
      <EmojiPopover
        onPick={onEmoji}
        closeOnPick
        isModal
        stickers={(close) => (
          <StickerGrid
            onPick={(image) => {
              onPicture(image)
              close()
            }}
          />
        )}
      >
        <button
          type="button"
          aria-label="All emoji and stickers"
          title="All emoji and stickers"
          className="ml-1 grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-accent"
        >
          <SmilePlusIcon className="size-5" />
        </button>
      </EmojiPopover>
    </div>
  )
}

function StickerGrid({ onPick }: { onPick: EmojiOptionsProps["onPicture"] }) {
  const { service } = useAppContext()
  const mine = useMyStickers()

  const pick = async (url: string) => {
    const image = new Image()
    image.src = url
    try {
      await image.decode()
      onPick(image)
    } catch {
      toast.error("Could not open the sticker")
    }
  }
  const pickMine = async (sticker: ZernoStickerFile) => {
    const { id, bytes, type } = await service.files.copy(sticker)
    await pick(fileUrl(id, [bytes], type))
  }

  return (
    <ScrollArea className="h-84 w-72">
      <div className="grid grid-cols-4 gap-1 pr-2">
        {mine.map((file) => (
          <StickerCell
            key={file.sticker}
            name="your sticker"
            picture={file}
            onClick={() => pickMine(file)}
          />
        ))}
        {ZERNO_STICKERS.map(({ name, src }) => (
          <StickerCell
            key={name}
            name={name}
            picture={src}
            onClick={() => pick(src)}
          />
        ))}
      </div>
    </ScrollArea>
  )
}

interface StickerCellProps {
  name: string
  picture: ZernoStickerFile | string
  onClick: () => void
}

function StickerCell({ name, picture, onClick }: StickerCellProps) {
  return (
    <button
      type="button"
      aria-label={`Add ${name}`}
      onClick={onClick}
      className="aspect-square cursor-pointer rounded-lg p-1.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <UnsentPicture picture={picture} />
    </button>
  )
}

// MARK: Its parts

function Row({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex max-w-full items-center justify-center gap-1",
        className
      )}
      {...props}
    />
  )
}
