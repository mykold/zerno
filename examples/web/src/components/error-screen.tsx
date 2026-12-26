import { CheckIcon, ChevronDownIcon, CopyIcon } from "lucide-react"

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { useCopied } from "@/hooks/browser"
import { BuildVersion } from "@/components/build-version"
import { DeleteDataDialog } from "@/components/delete-data-dialog"

export interface ErrorScreenProps {
  icon: React.ReactNode
  title: string
  description: React.ReactNode
  /** Between the words and the actions */
  children?: React.ReactNode
  /** The way out, the first one is the main action */
  actions?: React.ReactNode
  /** Shown under Details, for a bug report */
  error?: unknown
  /** Offers deleting all data as the last resort */
  canDeleteData?: boolean
}

/** A whole page for when the app cannot go on */
export function ErrorScreen({
  icon,
  title,
  description,
  children,
  actions,
  error,
  canDeleteData = false,
}: ErrorScreenProps) {
  return (
    <div className="flex h-dvh w-full flex-col items-center justify-center bg-background px-4 text-foreground">
      <Empty className="w-full max-w-md flex-none">
        <EmptyHeader>
          <EmptyMedia variant="icon" className="size-12 [&_svg]:size-6">
            {icon}
          </EmptyMedia>
          <EmptyTitle className="text-lg">{title}</EmptyTitle>
          <EmptyDescription className="text-sm">{description}</EmptyDescription>
        </EmptyHeader>
        {children}
        {actions && (
          <EmptyContent className="flex-row justify-center gap-2">
            {actions}
          </EmptyContent>
        )}
        {(error !== undefined || canDeleteData) && (
          <ErrorDetails error={error} canDeleteData={canDeleteData} />
        )}
      </Empty>
    </div>
  )
}

function ErrorDetails({
  error,
  canDeleteData,
}: {
  error: unknown
  canDeleteData: boolean
}) {
  const [copied, showCopied] = useCopied()

  let message = String(error)
  let stack = ""
  if (error instanceof Error) {
    message = error.message
    stack = error.stack ?? ""
  }
  const report = [
    message,
    stack,
    `Version ${import.meta.env.BUILD_VERSION}`,
    navigator.userAgent,
  ]
    .filter(Boolean)
    .join("\n\n")

  const copy = async () => {
    await navigator.clipboard.writeText(report)
    showCopied()
  }

  return (
    <Collapsible className="w-full text-left">
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="group mx-auto flex text-muted-foreground"
        >
          Details
          <ChevronDownIcon className="transition-transform group-data-[state=open]:rotate-180" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2 flex flex-col gap-3">
        {error !== undefined && (
          <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3">
            <pre className="max-h-40 overflow-auto font-mono text-xs break-words whitespace-pre-wrap text-muted-foreground select-text">
              {message}
            </pre>
            <Button
              variant="outline"
              size="xs"
              className="self-start"
              onClick={copy}
            >
              {copied ? <CheckIcon /> : <CopyIcon />}
              {copied ? "Copied" : "Copy for a bug report"}
            </Button>
          </div>
        )}
        {canDeleteData && (
          <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">
              If nothing helps, start over on this device. Your account stays
              only if another device is linked to it.
            </p>
            <DeleteDataDialog
              details={
                <p className="text-sm">
                  Your account stays only if another device is linked to it.
                </p>
              }
            >
              <Button variant="destructive" size="xs" className="shrink-0">
                Delete all data
              </Button>
            </DeleteDataDialog>
          </div>
        )}
        <BuildVersion className="text-center" />
      </CollapsibleContent>
    </Collapsible>
  )
}
