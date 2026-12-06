import { useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

export interface OnboardingProps {
  onCreate: () => Promise<void>
}

export function Onboarding({ onCreate }: OnboardingProps) {
  const [isCreating, setIsCreating] = useState(false)
  const [isHintOpen, setIsHintOpen] = useState(false)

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

  return (
    <TooltipProvider delayDuration={300}>
      <OnboardingFrame>
        <Button onClick={handleCreate} disabled={isCreating}>
          Create account
        </Button>
        <Tooltip open={isHintOpen} onOpenChange={setIsHintOpen}>
          <TooltipTrigger asChild>
            <span
              tabIndex={0}
              onClick={(e) => {
                e.preventDefault()
                setIsHintOpen(true)
              }}
            >
              <Button variant="outline" disabled className="w-full">
                Link to an account
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>Not implemented yet</TooltipContent>
        </Tooltip>
      </OnboardingFrame>
    </TooltipProvider>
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
