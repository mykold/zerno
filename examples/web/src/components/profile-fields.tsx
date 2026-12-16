import { useId, useRef, useState } from "react"
import { CameraIcon, Trash2Icon, UserIcon } from "lucide-react"

import { AvatarCropper } from "@/components/avatar-cropper"
import { AvatarPhoto } from "@/components/identity-avatar"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MAX_NAME_LENGTH, type ZernoAvatar } from "@/service"

export interface ProfileDraft {
  name: string
  avatar?: ZernoAvatar
}

export interface ProfileFieldsProps {
  draft: ProfileDraft
  onChange: (changes: Partial<ProfileDraft>) => void
  /** What others see without a photo */
  fallback?: React.ReactNode
}

/** Your own name and photo */
export function ProfileFields({
  draft,
  onChange,
  fallback,
}: ProfileFieldsProps) {
  const nameId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [photo, setPhoto] = useState<File>()

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhoto(e.target.files?.[0])
    // Picking the same file again is a change too
    e.target.value = ""
  }

  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-3">
        {draft.avatar || !fallback ? (
          <Avatar className="size-14">
            {draft.avatar ? (
              <AvatarPhoto avatar={draft.avatar} />
            ) : (
              <AvatarFallback>
                <UserIcon className="size-6" />
              </AvatarFallback>
            )}
          </Avatar>
        ) : (
          fallback
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => input.current?.click()}
          >
            <CameraIcon />
            {draft.avatar ? "Change photo" : "Add photo"}
          </Button>
          {draft.avatar && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChange({ avatar: undefined })}
            >
              <Trash2Icon />
              Remove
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
      </div>
      <div className="grid gap-1">
        <Label
          className="text-xs font-normal text-muted-foreground"
          htmlFor={nameId}
        >
          Name
        </Label>
        <Input
          id={nameId}
          value={draft.name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(e) => onChange({ name: e.target.value })}
          placeholder="e.g. Alice"
          autoComplete="off"
        />
      </div>
      {photo && (
        <AvatarCropper
          photo={photo}
          onCrop={(avatar) => onChange({ avatar })}
          onClose={() => setPhoto(undefined)}
        />
      )}
    </div>
  )
}
