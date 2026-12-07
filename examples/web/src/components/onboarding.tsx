import { useEffect, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { CopyIcon, Loader2Icon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { useLinkedWorkspace } from "@/hooks/use-linked-workspace"
import type { Service } from "@/service"

export interface OnboardingProps {
  service: Service
  onCreate: () => Promise<void>
  onLinked: (url: AutomergeUrl) => void
}

export function Onboarding({ service, onCreate, onLinked }: OnboardingProps) {
  const [isCreating, setIsCreating] = useState(false)
  const [isLinking, setIsLinking] = useState(false)

  const handleCreate = async () => {
    setIsCreating(true)
    try {
      await onCreate()
    } catch (e) {
      toast.error("Could not create account", {
        description: (e as Error).message,
      })
      setIsCreating(false)
    }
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
      <Button onClick={handleCreate} disabled={isCreating}>
        Create account
      </Button>
      <Button
        variant="outline"
        onClick={() => setIsLinking(true)}
        disabled={isCreating}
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

interface LinkAccountProps {
  service: Service
  onBack: () => void
  onLinked: (url: AutomergeUrl) => void
}

function LinkAccount({ service, onBack, onLinked }: LinkAccountProps) {
  const [code] = useState(() => service.zerno.identity.contactCard("string"))
  const url = useLinkedWorkspace(service)

  useEffect(() => {
    if (url) onLinked(url)
  }, [url, onLinked])

  const copy = async () => {
    await navigator.clipboard.writeText(code)
    toast.success("Device code copied to clipboard")
  }

  return (
    <>
      <p className="text-center text-sm text-muted-foreground">
        On your other device open Settings, then Devices, and paste this code
      </p>
      <InputGroup>
        <InputGroupInput
          readOnly
          value={code}
          aria-label="Device code"
          onFocus={(e) => e.target.select()}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            aria-label="Copy device code"
            onClick={copy}
          >
            <CopyIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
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
