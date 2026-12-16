import { useState } from "react"
import { toast } from "sonner"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { useAppContext } from "@/app-context"
import { Identicon } from "@/components/identity-avatar"
import { CopyAccountCode, CopyIdentifier } from "@/components/profile"
import { PhotoField } from "@/components/photo-field"
import { useProfile } from "@/hooks/use-profiles"
import {
  cleanName,
  MAX_NAME_LENGTH,
  type ZernoAvatar,
  type ZernoProfile,
} from "@/service"

export function ProfileTab() {
  const { account } = useAppContext()
  const profile = useProfile(account)

  return (
    <div className="grid gap-4">
      {profile ? (
        <ProfileForm key={profile.name} id={account} profile={profile} />
      ) : (
        <p className="text-sm text-muted-foreground">
          Your profile is still loading.
        </p>
      )}
      <div data-tour="account-code">
        <CopyAccountCode
          id={account}
          about="Send it to someone, with it they add you to a channel"
        />
      </div>
    </div>
  )
}

function ProfileForm({ id, profile }: { id: string; profile: ZernoProfile }) {
  const { workspace, service } = useAppContext()
  const [name, setName] = useState(profile.name ?? "")
  const isChanged = cleanName(name) !== (profile.name ?? "")

  const save = async (changes: { name?: string; avatar?: ZernoAvatar }) => {
    try {
      await service.profiles.edit({ workspace, ...changes })
    } catch (e) {
      toast.error("Could not save your profile", {
        description: (e as Error).message,
      })
      return false
    }
    return true
  }

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isChanged) return
    if (!(await save({ name }))) return
    toast.success("Name saved")
  }

  const savePhoto = async (avatar: ZernoAvatar | undefined) => {
    if (!(await save({ avatar }))) return
    toast.success(avatar ? "Photo saved" : "Photo removed")
  }

  return (
    <form onSubmit={saveName} className="grid gap-4">
      <PhotoField
        avatar={profile.avatar}
        fallback={<Identicon id={id} className="size-20" />}
        onChange={savePhoto}
      />
      <div className="grid gap-1" data-tour="name">
        <Label
          className="text-xs font-normal text-muted-foreground"
          htmlFor="profile-name"
        >
          Name
        </Label>
        <InputGroup>
          <InputGroupInput
            id="profile-name"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Alice"
            autoComplete="off"
          />
          {isChanged && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton type="submit" size="xs" variant="default">
                Save
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Everyone in your channels sees your photo and name.
        </p>
        <CopyIdentifier id={id} short />
      </div>
    </form>
  )
}
