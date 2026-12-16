import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Slider } from "@/components/ui/slider"
import { cropAvatar, type Crop } from "@/lib/crop-avatar"
import type { ZernoAvatar } from "@/service"

const MAX_ZOOM = 5

export interface AvatarCropperProps {
  photo: File
  onCrop: (avatar: ZernoAvatar) => void
  onClose: () => void
}

/** Picks the part of `photo` that becomes the avatar */
export function AvatarCropper({ photo, onCrop, onClose }: AvatarCropperProps) {
  const [image, setImage] = useState<HTMLImageElement>()
  const [crop, setCrop] = useState<Crop>({ x: 0, y: 0, side: 1 })
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const url = URL.createObjectURL(photo)
    const image = new Image()
    image.onload = () => {
      const { naturalWidth: width, naturalHeight: height } = image
      setImage(image)
      setCrop({ x: width / 2, y: height / 2, side: Math.min(width, height) })
    }
    image.onerror = () => {
      toast.error("Could not open this photo", {
        description: "This browser cannot read its format.",
      })
      onCloseRef.current()
    }
    image.src = url
    return () => {
      image.onload = null
      image.onerror = null
      URL.revokeObjectURL(url)
    }
  }, [photo])

  const save = async () => {
    try {
      onCrop(await cropAvatar(image!, crop))
    } catch (e) {
      toast.error("Could not use this photo", {
        description: (e as Error).message,
      })
    }
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xs">
        <DialogHeader>
          <DialogTitle>Crop photo</DialogTitle>
          <DialogDescription>
            Drag to move, scroll or pinch to zoom
          </DialogDescription>
        </DialogHeader>
        <CropFrame image={image} crop={crop} onChange={setCrop}>
          {image && (
            <img
              src={image.src}
              alt=""
              draggable={false}
              className="absolute max-w-none"
              style={position(image, crop)}
            />
          )}
        </CropFrame>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button onClick={save} disabled={!image}>
            Use photo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Where the whole photo lies for the crop to fill the frame */
function position(image: HTMLImageElement, crop: Crop) {
  const percent = (pixels: number) => `${(pixels / crop.side) * 100}%`
  return {
    width: percent(image.naturalWidth),
    height: percent(image.naturalHeight),
    left: percent(crop.side / 2 - crop.x),
    top: percent(crop.side / 2 - crop.y),
  }
}

// MARK: CropFrame

interface CropFrameProps {
  image: HTMLImageElement | undefined
  crop: Crop
  onChange: (update: (crop: Crop) => Crop) => void
  children: React.ReactNode
}

function CropFrame({ image, crop, onChange, children }: CropFrameProps) {
  const frame = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const fullSide = image ? Math.min(image.naturalWidth, image.naturalHeight) : 1

  // Moves by parts of the frame, so the photo follows the finger at any zoom
  const change = (right: number, down: number, zoom: number) => {
    if (!image) return
    const { naturalWidth: width, naturalHeight: height } = image
    onChange((crop) => {
      const side = clamp(crop.side / zoom, fullSide / MAX_ZOOM, fullSide)
      const x = crop.x - right * crop.side
      const y = crop.y - down * crop.side
      return {
        side,
        x: clamp(x, side / 2, width - side / 2),
        y: clamp(y, side / 2, height - side / 2),
      }
    })
  }

  const changeRef = useRef(change)
  useEffect(() => {
    changeRef.current = change
  })
  // React listens to the wheel passively, and the dialog would scroll
  useEffect(() => {
    const element = frame.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      changeRef.current(0, 0, Math.exp(-e.deltaY / 500))
    }
    element.addEventListener("wheel", onWheel, { passive: false })
    return () => element.removeEventListener("wheel", onWheel)
  }, [])

  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const from = pointers.current.get(e.pointerId)
    if (!from) return
    const to = { x: e.clientX, y: e.clientY }
    let zoom = 1
    for (const [id, other] of pointers.current) {
      if (id === e.pointerId) continue
      const before = Math.hypot(from.x - other.x, from.y - other.y)
      zoom = Math.hypot(to.x - other.x, to.y - other.y) / Math.max(before, 1)
    }
    // With two fingers each moves the photo by its half
    const size = e.currentTarget.clientWidth * pointers.current.size
    change((to.x - from.x) / size, (to.y - from.y) / size, zoom)
    pointers.current.set(e.pointerId, to)
  }

  const onPointerEnd = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = 0.05
    switch (e.key) {
      case "ArrowLeft":
        change(-step, 0, 1)
        break
      case "ArrowRight":
        change(step, 0, 1)
        break
      case "ArrowUp":
        change(0, -step, 1)
        break
      case "ArrowDown":
        change(0, step, 1)
        break
      default:
        return
    }
    e.preventDefault()
  }

  return (
    <div className="grid gap-4">
      <div
        ref={frame}
        role="group"
        aria-label="Photo, arrow keys move it"
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onKeyDown={onKeyDown}
        className="relative mx-auto aspect-square w-full max-w-64 cursor-grab touch-none overflow-hidden rounded-lg bg-muted outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing"
      >
        {children}
        {/* Dims what is cut off, the avatar is a circle */}
        <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgb(0_0_0/0.55)]" />
      </div>
      <Slider
        aria-label="Zoom"
        min={1}
        max={MAX_ZOOM}
        step={0.05}
        value={[fullSide / crop.side]}
        onValueChange={([zoom]) => change(0, 0, (zoom * crop.side) / fullSide)}
      />
    </div>
  )
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}
