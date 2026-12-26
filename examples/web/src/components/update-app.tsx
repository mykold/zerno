import { DownloadIcon, RotateCwIcon } from "lucide-react"

import { ErrorScreen } from "@/components/error-screen"
import { SettingsButton } from "@/components/settings/settings-button"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { SidebarTrigger } from "@/components/ui/sidebar"

// Pages come from the server first, so a reload brings the newest build
function UpdateButton() {
  return (
    <Button onClick={() => location.reload()}>
      <RotateCwIcon />
      Update
    </Button>
  )
}

/** For an account that another device opened with a newer build */
export function UpdateApp() {
  return (
    <ErrorScreen
      icon={<DownloadIcon />}
      title="Update Zerno"
      description="Your account was opened in a newer version. Update this device to keep using it, nothing is lost."
      actions={
        <>
          <UpdateButton />
          <SettingsButton />
        </>
      }
    />
  )
}

/** For a channel that someone opened with a newer build */
export function UpdateToOpenChannel() {
  return (
    <div className="flex h-dvh w-full flex-col bg-background">
      <div className="flex h-12 shrink-0 items-center border-b px-3 md:px-6">
        <SidebarTrigger className="md:hidden" />
      </div>
      <Empty className="w-full flex-1">
        <EmptyHeader className="max-w-md">
          <EmptyMedia variant="icon" className="size-10">
            <DownloadIcon className="size-5" />
          </EmptyMedia>
          <EmptyTitle className="text-lg">
            Update Zerno to open this channel
          </EmptyTitle>
          <EmptyDescription className="text-sm">
            It was upgraded in a newer version. Your messages are still there.
          </EmptyDescription>
        </EmptyHeader>
        <UpdateButton />
      </Empty>
    </div>
  )
}
