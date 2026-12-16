import type { AutomergeUrl } from "zerno-core"
import { useDocument, useDocumentProgress, usePower } from "zerno-react"
import { useNavigate } from "react-router"

import Layout from "@/components/layout"
import { useSelectedChannelUrl } from "@/hooks/use-selected-channel-url"
import { AppSidebar } from "@/components/sidebar/app-sidebar"
import { ChannelHeader } from "@/components/channel/header"
import {
  ChannelMessageList,
  ChannelMessageListSkeleton,
} from "@/components/chat/list"
import { ChannelInput, ChannelInputSkeleton } from "@/components/channel/input"
import { SelectionBar } from "@/components/channel/selection-bar"
import { NotesPane } from "@/components/notes/notes-pane"
import { useNotesView } from "@/hooks/use-notes-view"
import { MessageEditingProvider } from "@/hooks/use-message-editing"
import { MessageSelectionProvider } from "@/hooks/use-message-selection"
import type { ZernoChannel } from "@/service"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"
import { useAppContext } from "@/app-context"
import {
  MessageCircleIcon,
  ShieldOffIcon,
  XIcon,
  ShieldQuestionIcon,
} from "lucide-react"
import { Suspense } from "react"
import { cn } from "cn"

export function NoChannelSelected() {
  return (
    <Empty className="h-dvh w-full max-md:hidden">
      <EmptyHeader className="max-w-md">
        <EmptyMedia variant="icon" className="size-10">
          <MessageCircleIcon className="size-5" />
        </EmptyMedia>
        <EmptyTitle className="text-lg">No channel selected</EmptyTitle>
        <EmptyDescription className="text-sm">
          Select a channel from the sidebar to start messaging.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export function ChannelSkeleton() {
  return (
    <div className="flex h-dvh w-full flex-col bg-background">
      <div className="flex h-12 shrink-0 items-center border-b px-3 md:px-6">
        <SidebarTrigger className="md:hidden" />
      </div>
      <ChannelMessageListSkeleton />
      <ChannelInputSkeleton />
    </div>
  )
}

function ChannelUnavailable({ url }: { url: AutomergeUrl }) {
  const { service, workspace } = useAppContext()
  const navigate = useNavigate()

  const close = async () => {
    await service.workspaces.closeChannel({ workspace, channelId: url })
    navigate("/")
  }

  return (
    <div className="flex h-dvh w-full flex-col bg-background">
      <div className="flex h-12 shrink-0 items-center border-b px-3 md:px-6">
        <SidebarTrigger className="md:hidden" />
      </div>
      <Empty className="w-full flex-1">
        <EmptyHeader className="max-w-md">
          <EmptyMedia variant="icon" className="size-10">
            <ShieldQuestionIcon className="size-5" />
          </EmptyMedia>
          <EmptyTitle className="text-lg">Channel unavailable</EmptyTitle>
          <EmptyDescription className="text-sm">
            It appears once it syncs and you have power over it.
          </EmptyDescription>
        </EmptyHeader>
        <Button variant="destructive" size="sm" onClick={close}>
          <XIcon />
          Close
        </Button>
      </Empty>
    </div>
  )
}

// A removed member's device cannot open the channel again after a reload
function ChannelNoAccess({ url }: { url: AutomergeUrl }) {
  const { service, workspace } = useAppContext()
  const navigate = useNavigate()

  const close = async () => {
    await service.workspaces.closeChannel({ workspace, channelId: url })
    navigate("/")
  }

  return (
    <div className="flex h-dvh w-full flex-col bg-background">
      <div className="flex h-12 shrink-0 items-center border-b px-3 md:px-6">
        <SidebarTrigger className="md:hidden" />
      </div>
      <Empty className="w-full flex-1">
        <EmptyHeader className="max-w-md">
          <EmptyMedia variant="icon" className="size-10">
            <ShieldOffIcon className="size-5" />
          </EmptyMedia>
          <EmptyTitle className="text-lg">No access</EmptyTitle>
          <EmptyDescription className="text-sm">
            You have no power over this channel. If you were removed from it,
            this device can no longer open its messages.
          </EmptyDescription>
        </EmptyHeader>
        <Button variant="destructive" size="sm" onClick={close}>
          <XIcon />
          Close
        </Button>
      </Empty>
    </div>
  )
}

export function App() {
  const selectedChannelUrl = useSelectedChannelUrl()
  const [selectedChannel] = useDocument<ZernoChannel>(selectedChannelUrl, {
    suspense: false,
  })
  const state = useDocumentProgress(selectedChannelUrl)
  const power = usePower(selectedChannelUrl)
  const { view: notesView } = useNotesView()

  return (
    <Layout sidebar={<AppSidebar />}>
      {!selectedChannelUrl ? (
        <NoChannelSelected />
      ) : !selectedChannel && power === null ? (
        <ChannelNoAccess url={selectedChannelUrl} />
      ) : !selectedChannel && state === "unavailable" ? (
        <ChannelUnavailable url={selectedChannelUrl} />
      ) : !selectedChannel ? (
        <ChannelSkeleton />
      ) : (
        <div className="@container/channel relative flex h-dvh w-full bg-background">
          <div
            className={cn(
              "relative flex min-w-0 flex-1 flex-col",
              // Without room for both the notes cover the chat
              notesView && "@max-3xl/channel:invisible"
            )}
          >
            <ChannelHeader url={selectedChannelUrl} channel={selectedChannel} />
            {/* Keyed so the refs never carry one channel's state into another */}
            <MessageEditingProvider
              key={selectedChannelUrl}
              channelUrl={selectedChannelUrl}
            >
              <MessageSelectionProvider>
                <ChannelMessageList
                  selectedChannelUrl={selectedChannelUrl}
                  selectedChannel={selectedChannel}
                />
                <SelectionBar>
                  <Suspense fallback={<ChannelInputSkeleton />}>
                    <ChannelInput selectedChannelUrl={selectedChannelUrl} />
                  </Suspense>
                </SelectionBar>
              </MessageSelectionProvider>
            </MessageEditingProvider>
          </div>
          {notesView && (
            <NotesPane
              key={`notes-${selectedChannelUrl}`}
              channelUrl={selectedChannelUrl}
              channel={selectedChannel}
              view={notesView}
            />
          )}
        </div>
      )}
    </Layout>
  )
}

export default App
