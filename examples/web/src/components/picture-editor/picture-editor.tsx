import {
  CheckIcon,
  CropIcon,
  PencilIcon,
  PlusIcon,
  Redo2Icon,
  SmileIcon,
  Trash2Icon,
  TypeIcon,
  Undo2Icon,
  XIcon,
  type LucideIcon,
} from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { useEffect, useMemo, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog"
import { changeOf, rememberChange, useEditHistory } from "@/hooks/pictures"
import {
  cropOf,
  finishEdit,
  loadFonts,
  sizeOf,
  squareIn,
  startEdit,
  turnEdit,
  turnPicture,
  type PictureEdit,
  type PictureKind,
  type Shape,
  type TextStyle,
  type Thing,
} from "@/lib/picture-edit"
import { prepareSticker, prepareWithMetadata } from "@/lib/prepare-file"
import type { UnsentFile } from "@/lib/metadata"
import { EditorButton } from "./editor-button"
import "./fonts.css"
import { Stage, type Brush, type Tool } from "./stage"
import {
  BrushOptions,
  EmojiOptions,
  ShapeOptions,
  TextOptions,
} from "./tool-options"

const TITLES: Record<PictureKind, string> = {
  photo: "Edit photo",
  sticker: "New sticker",
}

const TOOLS: Record<Tool, { label: string; icon: LucideIcon }> = {
  crop: { label: "Shape and size", icon: CropIcon },
  draw: { label: "Draw", icon: PencilIcon },
  text: { label: "Text", icon: TypeIcon },
  emoji: { label: "Emoji and stickers", icon: SmileIcon },
}

export interface PictureEditorProps {
  file: UnsentFile
  /** What it becomes */
  kind: PictureKind
  onDone: (file: UnsentFile) => Promise<void> | void
  onClose: () => void
}

// Lazy-loaded with its font. Dark in both themes, like the photo viewer
export default function PictureEditor(props: PictureEditorProps) {
  const { file, kind, onClose } = props
  // A photo goes on from where it was left, a sticker starts with its look
  const change = kind === "photo" ? changeOf(file) : undefined
  const original = change?.original ?? file
  const [bitmap, setBitmap] = useState<ImageBitmap>()
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    let isGone = false
    const blob = new Blob([original.bytes.slice()], { type: original.type })
    Promise.all([createImageBitmap(blob), loadFonts()]).then(
      ([bitmap]) => {
        if (!isGone) setBitmap(bitmap)
      },
      (e: Error) => {
        if (isGone) return
        toast.error(`Could not open ${original.name}`, {
          description: e.message,
        })
        onCloseRef.current()
      }
    )
    return () => {
      isGone = true
    }
  }, [original])

  if (!bitmap) return <div className="fixed inset-0 z-50 bg-black/80" />
  return (
    <Editor
      {...props}
      original={original}
      bitmap={bitmap}
      start={change?.edit ?? startEdit(bitmap, kind)}
    />
  )
}

interface EditorProps extends PictureEditorProps {
  original: UnsentFile
  bitmap: ImageBitmap
  start: PictureEdit
}

function Editor({
  file,
  kind,
  onDone,
  onClose,
  original,
  bitmap,
  start,
}: EditorProps) {
  const { edit, canUndo, canRedo, commit, adjust, forget, undo, redo } =
    useEditHistory(start)
  const [tool, setTool] = useState<Tool>(kind === "photo" ? "draw" : "crop")
  const [brush, setBrush] = useState<Brush>({
    pen: "pen",
    color: "#ef4444",
    width: 1.2,
  })
  const [textColor, setTextColor] = useState("#ffffff")
  const [textStyle, setTextStyle] = useState<TextStyle>("outline")
  const [pickedId, setPickedId] = useState<string>()
  const [isSaving, setIsSaving] = useState(false)
  const [isLeaving, setIsLeaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const typedId = useRef<string>(undefined)

  const { turns } = edit
  const from = useMemo(() => turnPicture(bitmap, turns), [bitmap, turns])

  let picked: Thing | undefined
  for (const thing of edit.things) {
    if (thing.kind !== "stroke" && thing.id === pickedId) picked = thing
  }

  // MARK: Things

  const pick = (thing: Thing | undefined) => {
    if (thing?.id === pickedId) return
    if (picked?.kind === "text" && !picked.text.trim()) forget(picked.id)
    typedId.current = undefined
    setPickedId(thing?.id)
    if (!thing) return
    setTool(thing.kind === "text" ? "text" : "emoji")
    if (thing.kind !== "text") return
    setTextColor(thing.color)
    setTextStyle(thing.style)
  }

  const replace = (thing: Thing): PictureEdit => ({
    ...edit,
    things: edit.things.map((old) => (old.id === thing.id ? thing : old)),
  })

  /** Where a new one comes, not right over the one before */
  const newPlace = (share: number, down: number) => {
    const { x, y, width, height } = cropOf(edit, from.picture)
    const things = edit.things.filter(({ kind }) => kind !== "stroke")
    const step = (things.length % 4) * 0.08
    return {
      id: crypto.randomUUID(),
      x: x + width / 2,
      y: y + height * (down - step),
      size: Math.min(width, height) * share,
      angle: 0,
    }
  }

  const add = (thing: Thing) => {
    commit({ ...edit, things: [...edit.things, thing] })
    setPickedId(thing.id)
  }

  const addText = () => {
    const text: Thing = {
      ...newPlace(0.14, 0.7),
      kind: "text",
      text: "",
      color: textColor,
      style: textStyle,
    }
    typedId.current = text.id
    // A phone opens its keyboard only during the tap
    flushSync(() => {
      setTool("text")
      add(text)
    })
    inputRef.current!.focus()
  }

  const type = (text: string) => {
    if (picked?.kind !== "text") return
    const typed = { ...picked, text }
    // A long one gets smaller instead of going over the edge
    const room = cropOf(edit, from.picture).width * 0.95
    typed.size *= Math.min(1, room / sizeOf(typed).width)
    const next = replace(typed)
    if (typedId.current === picked.id) adjust(next)
    else commit(next)
    typedId.current = picked.id
  }

  const deletePicked = () => {
    if (!picked) return
    const { id } = picked
    commit({ ...edit, things: edit.things.filter((thing) => thing.id !== id) })
    setPickedId(undefined)
  }

  // MARK: Tools

  const openTool = (next: Tool) => {
    if (next === "text" && picked?.kind !== "text") {
      if (picked) setPickedId(undefined)
      addText()
      return
    }
    pick(undefined)
    setTool(next)
  }

  const changeShape = (shape: Shape) => {
    const next = { ...edit, shape }
    if (shape === "lasso") next.lasso = []
    else if (shape !== "free" && shape !== "whole")
      next.crop = squareIn(edit.crop)
    commit(next)
  }

  const goBack = (step: () => void) => {
    typedId.current = undefined
    setPickedId(undefined)
    step()
  }

  // MARK: The end

  const save = async () => {
    // An empty text is only a place for one
    const things = edit.things.filter(
      (thing) => thing.kind !== "text" || thing.text.trim()
    )
    const finished = { ...edit, things }
    setIsSaving(true)
    try {
      const picture = {
        bitmap: finishEdit(finished, from, kind).transferToImageBitmap(),
        name: original.name,
        type: original.type,
        metadata: original.metadata,
      }
      if (kind === "sticker") {
        await onDone(await prepareSticker(picture))
      } else {
        const edited = await prepareWithMetadata(picture)
        edited.keepsMetadata = file.keepsMetadata
        rememberChange(edited, { original, edit: finished })
        await onDone(edited)
      }
      onClose()
    } catch (e) {
      toast.error("Could not save the picture", {
        description: (e as Error).message,
      })
      setIsSaving(false)
    }
  }

  const leave = () => {
    if (canUndo) setIsLeaving(true)
    else onClose()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey)) return
    // The field has its own
    if (e.target === inputRef.current) return
    if (e.code === "KeyZ") goBack(e.shiftKey ? redo : undo)
    else if (e.code === "KeyY") goBack(redo)
    else return
    e.preventDefault()
  }

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && leave()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-neutral-950" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // Portalled, yet its events still bubble to what opened it
          onContextMenu={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={onKeyDown}
          onEscapeKeyDown={(e) => {
            if (!picked) return
            e.preventDefault()
            pick(undefined)
          }}
          onOpenAutoFocus={(e) => e.preventDefault()}
          // Above the keyboard of a phone
          className="dark fixed inset-x-0 top-[var(--visible-middle,50%)] z-50 flex h-[var(--visible-height,100dvh)] -translate-y-1/2 flex-col bg-neutral-950 text-foreground outline-none select-none"
        >
          <DialogPrimitive.Title className="sr-only">
            {TITLES[kind]}
          </DialogPrimitive.Title>

          <div className="flex shrink-0 items-center gap-1 p-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <EditorButton label="Cancel" onClick={leave}>
              <XIcon />
            </EditorButton>
            <div className="flex flex-1 justify-center gap-1">
              <EditorButton
                label="Undo"
                disabled={!canUndo}
                onClick={() => goBack(undo)}
              >
                <Undo2Icon />
              </EditorButton>
              <EditorButton
                label="Redo"
                disabled={!canRedo}
                onClick={() => goBack(redo)}
              >
                <Redo2Icon />
              </EditorButton>
              <EditorButton
                label="Delete"
                disabled={!picked}
                onClick={deletePicked}
              >
                <Trash2Icon />
              </EditorButton>
            </div>
            <EditorButton
              label={kind === "photo" ? "Done" : "Add"}
              disabled={isSaving}
              onClick={save}
              className="rounded-full bg-primary text-primary-foreground hover:bg-primary/80 hover:text-primary-foreground dark:hover:bg-primary/80"
            >
              <CheckIcon />
            </EditorButton>
          </div>

          <Stage
            kind={kind}
            edit={edit}
            from={from}
            tool={tool}
            brush={brush}
            picked={picked}
            onPick={pick}
            onCommit={commit}
            onAdjust={adjust}
            onDelete={deletePicked}
          />

          {/* As high for every tool, or the picture would jump */}
          <div className="flex h-24 shrink-0 flex-col items-center justify-center gap-1 md:h-16 md:flex-row md:gap-6">
            {tool === "crop" && (
              <ShapeOptions
                kind={kind}
                shape={edit.shape}
                hasBorder={edit.hasBorder}
                onShape={changeShape}
                onBorder={() => commit({ ...edit, hasBorder: !edit.hasBorder })}
                onTurn={() => commit(turnEdit(edit, from.picture.height))}
              />
            )}
            {tool === "draw" && (
              <BrushOptions brush={brush} onChange={setBrush} />
            )}
            {tool === "text" && picked?.kind === "text" && (
              <TextOptions
                inputRef={inputRef}
                text={picked.text}
                color={picked.color}
                style={picked.style}
                onText={type}
                onColor={(color) => {
                  setTextColor(color)
                  commit(replace({ ...picked, color }))
                }}
                onStyle={(style) => {
                  setTextStyle(style)
                  commit(replace({ ...picked, style }))
                }}
                onEnter={() => pick(undefined)}
              />
            )}
            {tool === "text" && !picked && (
              <EditorButton label="Add text" onClick={addText}>
                <PlusIcon />
              </EditorButton>
            )}
            {tool === "emoji" && (
              <EmojiOptions
                onEmoji={(emoji) =>
                  add({ ...newPlace(0.25, 0.3), kind: "emoji", emoji })
                }
                onPicture={(image) =>
                  add({ ...newPlace(0.35, 0.3), kind: "picture", image })
                }
              />
            )}
          </div>

          <div className="flex shrink-0 justify-center gap-3 border-t p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            {(Object.keys(TOOLS) as Tool[]).map((name) => {
              const { label, icon: Icon } = TOOLS[name]
              return (
                <EditorButton
                  key={name}
                  label={label}
                  isOn={name === tool}
                  onClick={() => openTool(name)}
                  className="h-11 w-14 rounded-xl [&_svg]:size-6"
                >
                  <Icon />
                </EditorButton>
              )
            })}
          </div>

          <LeaveDialog
            open={isLeaving}
            setOpen={setIsLeaving}
            onLeave={onClose}
          />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

interface LeaveDialogProps {
  open: boolean
  setOpen: (open: boolean) => void
  onLeave: () => void
}

function LeaveDialog({ open, setOpen, onLeave }: LeaveDialogProps) {
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-xs">
        <DialogTitle>Discard your changes?</DialogTitle>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Keep editing
          </Button>
          <Button variant="destructive" autoFocus onClick={onLeave}>
            Discard
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
