import { useRef, useState } from "react"
import { CameraIcon, UserIcon } from "lucide-react"

import { AvatarCropper } from "@/components/avatar-cropper"
import { AvatarPhoto } from "@/components/identity-avatar"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import type { ZernoAvatar } from "@/service"

export interface PhotoFieldProps {
  avatar?: ZernoAvatar
  onChange: (avatar: ZernoAvatar | undefined) => void
  /** What others see without a photo */
  fallback?: React.ReactNode
}

/** Your own photo */
export function PhotoField({ avatar, onChange, fallback }: PhotoFieldProps) {
  const input = useRef<HTMLInputElement>(null)
  const [photo, setPhoto] = useState<File>()
  const [removed, setRemoved] = useState<ZernoAvatar>()

  const pick = () => input.current?.click()
  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhoto(e.target.files?.[0])
    // Picking the same file again is a change too
    e.target.value = ""
  }

  let picture = fallback ?? (
    <Avatar className="size-20">
      <AvatarFallback>
        <UserIcon className="size-8" />
      </AvatarFallback>
    </Avatar>
  )
  if (avatar) {
    picture = (
      <Avatar className="size-20">
        <AvatarPhoto avatar={avatar} />
      </Avatar>
    )
  }

  return (
    <div className="flex items-center gap-4">
      {/* The same as the button beside it, so not announced twice */}
      <button
        type="button"
        aria-hidden
        tabIndex={-1}
        data-tour="photo"
        onClick={pick}
        className="relative shrink-0 cursor-pointer rounded-full hover:opacity-90"
      >
        {picture}
        <span className="absolute right-0 bottom-0 flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-popover">
          <CameraIcon className="size-4" />
        </span>
      </button>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={pick}>
          {avatar ? "Change photo" : "Add photo"}
        </Button>
        {avatar && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setRemoved(avatar)
              onChange(undefined)
            }}
          >
            Remove
          </Button>
        )}
        {!avatar && removed && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange(removed)}
          >
            Undo
          </Button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label="Photo"
        className="hidden"
        onChange={onPick}
      />
      {photo && (
        <AvatarCropper
          photo={photo}
          onCrop={onChange}
          onClose={() => setPhoto(undefined)}
        />
      )}
    </div>
  )
}
