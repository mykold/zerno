import { useRef } from "react"
import { XIcon } from "lucide-react"
import { toast } from "sonner"

import { IconAction } from "@/components/icon-action"
import { Choice } from "@/components/settings/choice"
import { ColorRow } from "@/components/settings/color-row"
import { FontSelect } from "@/components/settings/font-select"
import { ResetAction } from "@/components/settings/reset-action"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { prepareOrTell } from "@/hooks/files"
import { chooseMetadata } from "@/lib/metadata"
import {
  addFont,
  allColors,
  LOOK_LIMITS,
  READY_LOOK,
  resetOf,
} from "@/lib/theme"
import type { ZernoThemeDraft } from "@/service"

type Look = NonNullable<ZernoThemeDraft["look"]>

const FONTS = {
  "Geist Variable": "Geist",
  "Rubik Variable": "Rubik",
  "system-ui": "As in the system",
  Arial: "Arial",
  Georgia: "Georgia",
  Verdana: "Verdana",
}
const CODE_FONTS = {
  "ui-monospace": "As in the system",
  Consolas: "Consolas",
  "Courier New": "Courier New",
}
const FILLS = ["plain", "gradient", "photo"] as const
const FILL_TEXT = { plain: "Plain", gradient: "Gradient", photo: "Photo" }
const SHAPES = ["bubbles", "lines"] as const
const SHAPE_TEXT = { bubbles: "Bubbles", lines: "Text only" }

const ANGLE = 160
const FADE = 60

export interface LookFieldsProps {
  look: Look
  /** As it was when the editor opened */
  opened: Look
  colors: ZernoThemeDraft["colors"]
  onChange: (look: Look) => void
}

/** Everything in a theme but its colors */
export function LookFields(props: LookFieldsProps) {
  const { look, opened, onChange } = props
  const { font, codeFont, corners, spacing, textSize } = {
    ...READY_LOOK,
    ...look,
  }

  const set = (part: Partial<Look>) => onChange(tidyLook({ ...look, ...part }))
  const reset = (key: keyof Look) =>
    resetOf(look[key], opened[key], undefined, (value) => set({ [key]: value }))
  const resetFont = resetOf<Partial<Look>>(
    { font: look.font, fontFile: look.fontFile },
    { font: opened.font, fontFile: opened.fontFile },
    { font: undefined, fontFile: undefined },
    set
  )

  const chooseFont = async (original: File) => {
    const prepared = await prepareOrTell(original)
    if (!prepared) return
    const fontFile = chooseMetadata(prepared, false)
    try {
      await addFont(fontFile.id, [fontFile.bytes])
      set({ fontFile })
    } catch {
      toast.error(`${original.name} is not a font that the browser can read`)
    }
  }

  return (
    <>
      <Heading title="Font" onReset={resetFont} />
      {look.fontFile ? (
        <div className="flex h-10 items-center gap-2">
          <span className="min-w-0 flex-1 truncate">{look.fontFile.name}</span>
          <IconAction
            label="Remove the font"
            onClick={() => set({ fontFile: undefined })}
          >
            <XIcon />
          </IconAction>
        </div>
      ) : (
        <FontSelect
          label="Font"
          value={font}
          ready={FONTS}
          onChange={(font) => set({ font })}
        />
      )}
      <PickFile
        accept=".woff2,.woff,.ttf,.otf"
        onPick={chooseFont}
        className="mt-2"
      >
        Font from a file
      </PickFile>
      <Heading title="Font of code" onReset={reset("codeFont")} />
      <FontSelect
        label="Font of code"
        value={codeFont}
        ready={CODE_FONTS}
        onChange={(codeFont) => set({ codeFont })}
      />

      <FillFields {...props} />

      <Heading title="Messages" onReset={reset("isFlat")} />
      <Choice
        label="Messages"
        value={look.isFlat ? "lines" : "bubbles"}
        options={SHAPES}
        onChange={(shape) => set({ isFlat: shape === "lines" })}
        show={(shape) => SHAPE_TEXT[shape]}
      />
      <Range
        title="Text size"
        unit="%"
        value={textSize}
        {...LOOK_LIMITS.textSize}
        step={5}
        onChange={(textSize) => set({ textSize })}
        onReset={reset("textSize")}
      />
      <Range
        title="Spacing"
        unit="%"
        value={spacing}
        {...LOOK_LIMITS.spacing}
        step={10}
        onChange={(spacing) => set({ spacing })}
        onReset={reset("spacing")}
      />

      <h3 className="mt-5 mb-2 font-medium">Everywhere</h3>
      <Range
        title="Round corners"
        unit=" px"
        value={corners}
        {...LOOK_LIMITS.corners}
        step={1}
        onChange={(corners) => set({ corners })}
        onReset={reset("corners")}
      />
    </>
  )
}

/** Without what is as in the ready themes */
function tidyLook(look: Look): Look {
  const ready: Look = { ...READY_LOOK, isFlat: false }
  const next = { ...look }
  for (const key of Object.keys(next) as (keyof Look)[]) {
    if (next[key] === undefined || next[key] === ready[key]) delete next[key]
  }
  return next
}

// MARK: FillFields

function FillFields({ look, opened, colors, onChange }: LookFieldsProps) {
  const { fill } = look
  const secondColor = allColors(colors).ownMessages
  // What each kind was when the editor opened, or starts with
  const gradient =
    opened.fill?.kind === "gradient"
      ? opened.fill
      : { color: secondColor, angle: ANGLE }
  const openedFade = opened.fill?.kind === "photo" ? opened.fill.fade : FADE
  const photoInput = useRef<HTMLInputElement>(null)

  const choosePhoto = async (original: File) => {
    const prepared = await prepareOrTell(original)
    if (!prepared) return
    const photo = chooseMetadata(prepared, false)
    if (!photo.photo) {
      toast.error(`${original.name} is not a photo that the browser can read`)
      return
    }
    const fade = fill?.kind === "photo" ? fill.fade : FADE
    setFill({ kind: "photo", photo, fade })
  }

  const setFill = (fill: Look["fill"]) => onChange(tidyLook({ ...look, fill }))

  const chooseKind = (kind: (typeof FILLS)[number]) => {
    if (kind === "photo") {
      photoInput.current!.click()
      return
    }
    if (kind === "gradient") {
      setFill({ kind, color: secondColor, angle: ANGLE })
      return
    }
    setFill(undefined)
  }

  return (
    <>
      <Heading
        title="Behind the messages"
        onReset={resetOf(fill, opened.fill, undefined, setFill)}
      />
      <Choice
        label="Behind the messages"
        value={fill?.kind ?? "plain"}
        options={FILLS}
        onChange={chooseKind}
        show={(kind) => FILL_TEXT[kind]}
      />
      <FileInput
        ref={photoInput}
        label="Photo behind the messages"
        accept="image/*"
        onPick={choosePhoto}
      />
      {fill?.kind === "gradient" && (
        <>
          <ColorRow
            title="Second color"
            color={fill.color}
            onChange={(color) => setFill({ ...fill, color })}
            onReset={resetOf(fill.color, gradient.color, secondColor, (color) =>
              setFill({ ...fill, color })
            )}
          />
          <Range
            title="Direction"
            unit="°"
            value={fill.angle}
            {...LOOK_LIMITS.angle}
            step={5}
            onChange={(angle) => setFill({ ...fill, angle })}
            onReset={resetOf(fill.angle, gradient.angle, ANGLE, (angle) =>
              setFill({ ...fill, angle })
            )}
          />
        </>
      )}
      {fill?.kind === "photo" && (
        <>
          <Range
            title="Fade"
            unit="%"
            value={fill.fade}
            min={0}
            max={95}
            step={5}
            onChange={(fade) => setFill({ ...fill, fade })}
            onReset={resetOf(fill.fade, openedFade, FADE, (fade) =>
              setFill({ ...fill, fade })
            )}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => photoInput.current!.click()}
          >
            Another photo
          </Button>
        </>
      )}
    </>
  )
}

// MARK: Parts

interface HeadingProps {
  title: string
  onReset?: () => void
}

function Heading({ title, onReset }: HeadingProps) {
  return (
    <div className="mt-5 mb-2 flex items-center justify-between">
      <h3 className="font-medium">{title}</h3>
      <ResetAction title={title} onReset={onReset} />
    </div>
  )
}

interface RangeProps {
  title: string
  unit: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  onReset?: () => void
}

function Range({
  title,
  unit,
  value,
  onChange,
  onReset,
  ...limits
}: RangeProps) {
  return (
    <div className="grid gap-2 py-2">
      <div className="flex items-center gap-2">
        <span className="flex-1">{title}</span>
        <ResetAction title={title} onReset={onReset} />
        <span className="text-muted-foreground tabular-nums">
          {value}
          {unit}
        </span>
      </div>
      <Slider
        aria-label={title}
        value={[value]}
        onValueChange={([value]) => onChange(value)}
        {...limits}
      />
    </div>
  )
}

interface FileInputProps {
  ref: React.Ref<HTMLInputElement>
  label: string
  accept: string
  onPick: (file: File) => void
}

function FileInput({ ref, label, accept, onPick }: FileInputProps) {
  return (
    <input
      ref={ref}
      type="file"
      hidden
      aria-label={label}
      accept={accept}
      onChange={(e) => {
        const file = e.target.files?.[0]
        // The same one can be picked again
        e.target.value = ""
        if (file) onPick(file)
      }}
    />
  )
}

interface PickFileProps {
  accept: string
  onPick: (file: File) => void
  className?: string
  children: string
}

function PickFile({ accept, onPick, className, children }: PickFileProps) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className={className}
        onClick={() => input.current!.click()}
      >
        {children}
      </Button>
      <FileInput ref={input} label={children} accept={accept} onPick={onPick} />
    </>
  )
}
