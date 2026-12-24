import { use, useEffect, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { CopyIcon, Loader2Icon, Share2Icon } from "lucide-react"
import { toast } from "sonner"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { QrCode } from "@/components/qr-code"
import { useLinkedCode, useLinkedWorkspace } from "@/hooks/links"
import { deviceLink } from "@/lib/device-link"
import { PrivacySwitches } from "@/components/privacy-switches"
import { PhotoField } from "@/components/photo-field"
import {
  DEFAULT_PRIVACY,
  MAX_NAME_LENGTH,
  type AccountProblem,
  type Service,
  type ZernoAvatar,
  type ZernoPrivacy,
} from "@/service"

interface ProfileDraft {
  name: string
  avatar?: ZernoAvatar
}

/** What someone chooses before their account exists */
export interface AccountSetup extends ProfileDraft {
  privacy: ZernoPrivacy
  hasSkipped?: boolean
}

const PROBLEMS: Record<AccountProblem, string> = {
  lost: "This browser lost the data of your account, most often after the computer turned off suddenly. Link it again from another device where your account is.",
  removed:
    "This device was removed from your account. To use it here again, link it from another device where your account is.",
}

export interface OnboardingProps {
  service: Service
  /** Why the account that was here does not open */
  problem?: AccountProblem
  onCreate: (setup: AccountSetup) => Promise<void>
  onLinked: (url: AutomergeUrl) => void
}

export function Onboarding({
  service,
  problem,
  onCreate,
  onLinked,
}: OnboardingProps) {
  const [isSettingUp, setIsSettingUp] = useState(false)
  const [isLinking, setIsLinking] = useState(false)
  const [linkedCode] = useLinkedCode()

  if (isSettingUp) {
    return <SetUp onBack={() => setIsSettingUp(false)} onCreate={onCreate} />
  }

  if (isLinking) {
    return (
      <OnboardingFrame>
        <LinkAccount
          service={service}
          onBack={() => setIsLinking(false)}
          onLinked={onLinked}
        />
      </OnboardingFrame>
    )
  }

  return (
    <OnboardingFrame>
      {/* iOS keeps a home screen app apart from Safari, so a scanned link can
          land here */}
      {linkedCode && (
        <p className="text-center text-sm text-muted-foreground">
          To link a device, open this link where your account is, or paste it in
          Settings, then Devices
        </p>
      )}
      {problem && (
        <p className="pb-2 text-center text-sm text-muted-foreground">
          {PROBLEMS[problem]}
        </p>
      )}
      <Button
        variant={problem ? "outline" : "default"}
        className={cn(problem && "order-last")}
        onClick={() => setIsSettingUp(true)}
      >
        Create account
      </Button>
      <Button
        variant={problem ? "default" : "outline"}
        onClick={() => setIsLinking(true)}
      >
        Link to an account
      </Button>
    </OnboardingFrame>
  )
}

export function OnboardingSkeleton() {
  return (
    <OnboardingFrame>
      <Button disabled>Create account</Button>
      <Button variant="outline" disabled>
        Link to an account
      </Button>
    </OnboardingFrame>
  )
}

function OnboardingFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh w-full flex-col items-center justify-center gap-6 bg-background px-4 text-foreground">
      <div className="flex flex-col items-center gap-3">
        <img src="/favicon.svg" alt="" className="size-12" />
        <h1 className="text-xl font-semibold">zerno-web</h1>
      </div>
      <div className="flex w-full max-w-xs flex-col gap-2">{children}</div>
    </div>
  )
}

// MARK: SetUp

interface SetUpProps {
  onBack: () => void
  onCreate: (setup: AccountSetup) => Promise<void>
}

function SetUp({ onBack, onCreate }: SetUpProps) {
  const [profile, setProfile] = useState<ProfileDraft>({ name: "" })
  const [privacy, setPrivacy] = useState(DEFAULT_PRIVACY)
  const [isCreating, setIsCreating] = useState(false)

  const create = async (setup: AccountSetup) => {
    setIsCreating(true)
    try {
      await onCreate(setup)
    } catch (e) {
      toast.error("Could not create account", {
        description: (e as Error).message,
      })
      setIsCreating(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    create({ ...profile, privacy })
  }

  const skip = () =>
    create({ name: "", privacy: DEFAULT_PRIVACY, hasSkipped: true })

  return (
    <div className="h-dvh w-full overflow-y-auto bg-background text-foreground">
      <form
        onSubmit={handleSubmit}
        className="mx-auto flex min-h-full w-full max-w-sm flex-col justify-center gap-6 px-4 py-6"
      >
        <div className="grid gap-1">
          <h1 className="text-xl font-semibold">Set up your account</h1>
          <p className="text-sm text-muted-foreground">
            You can change all of this later.
          </p>
        </div>
        <section className="grid gap-3" aria-label="Profile">
          <PhotoField
            avatar={profile.avatar}
            onChange={(avatar) => setProfile((p) => ({ ...p, avatar }))}
          />
          <div className="grid gap-1">
            <Label
              className="text-xs font-normal text-muted-foreground"
              htmlFor="setup-name"
            >
              Name
            </Label>
            <Input
              id="setup-name"
              value={profile.name}
              maxLength={MAX_NAME_LENGTH}
              onChange={(e) =>
                setProfile((p) => ({ ...p, name: e.target.value }))
              }
              placeholder="e.g. Alice"
              autoComplete="off"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Everyone in your channels sees these. Both are optional.
          </p>
        </section>
        <section className="-mx-2 grid gap-1" aria-label="Privacy">
          <PrivacySwitches privacy={privacy} onChange={setPrivacy} />
        </section>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onBack}
            disabled={isCreating}
          >
            Back
          </Button>
          <Button
            type="button"
            variant="outline"
            className="ml-auto"
            onClick={skip}
            disabled={isCreating}
          >
            Skip
          </Button>
          <Button type="submit" disabled={isCreating}>
            Create account
          </Button>
        </div>
      </form>
    </div>
  )
}

// MARK: LinkAccount

interface LinkAccountProps {
  service: Service
  onBack: () => void
  onLinked: (url: AutomergeUrl) => void
}

function LinkAccount({ service, onBack, onLinked }: LinkAccountProps) {
  const [card] = useState(() => service.zerno.identity.contactCard())
  const link = deviceLink(use(card))
  const url = useLinkedWorkspace(service)

  useEffect(() => {
    if (url) onLinked(url)
  }, [url, onLinked])

  const copy = async () => {
    await navigator.clipboard.writeText(link)
    toast.success("Device link copied to clipboard")
  }

  const share = async () => {
    try {
      await navigator.share({ url: link })
    } catch (e) {
      if ((e as Error).name === "AbortError") return
      toast.error("Could not share", { description: (e as Error).message })
    }
  }

  return (
    <>
      <QrCode value={link} label="Device link" className="w-full" />
      <p className="text-center text-sm text-muted-foreground">
        Scan this code with the camera of a device where your account is
      </p>
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" onClick={copy}>
          <CopyIcon />
          Copy link
        </Button>
        {"share" in navigator && (
          <Button variant="outline" className="flex-1" onClick={share}>
            <Share2Icon />
            Share link
          </Button>
        )}
      </div>
      <p className="text-center text-sm text-muted-foreground">
        No camera? Send it the link and open it there, or paste it in Settings,
        then Devices
      </p>
      <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2Icon className="size-4 animate-spin" />
        Waiting for your other device
      </p>
      <Button variant="ghost" onClick={onBack}>
        Back
      </Button>
    </>
  )
}
