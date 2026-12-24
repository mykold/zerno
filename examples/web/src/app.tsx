import type { AutomergeUrl } from "zerno-core"
import {
  useDocHandle,
  useDocSelector,
  useDocument,
  useDocumentProgress,
  usePower,
} from "zerno-react"
import { useNavigate } from "react-router"

import Layout from "@/components/layout"
import {
  isBoardView,
  useChannelPane,
  useHasRoom,
  useNotesView,
  useSelectedChannelUrl,
} from "@/hooks/navigation"
import { AppSidebar } from "@/components/sidebar/app-sidebar"
import { ChannelHeader } from "@/components/channel/header"
import { ChannelPane } from "@/components/channel/channel-pane"
import {
  ChannelMessageList,
  ChannelMessageListSkeleton,
} from "@/components/chat/list"
import { ChannelInput, ChannelInputSkeleton } from "@/components/channel/input"
import { UpdateToOpenChannel } from "@/components/update-app"
import { SelectionBar } from "@/components/channel/selection-bar"
import { NotesPane } from "@/components/notes/notes-pane"
import { useChannelContent, useFollowLink, useSavedUrl } from "@/hooks/channels"
import { MessageEditingProvider } from "@/hooks/message-editing"
import { MessageSelectionProvider } from "@/hooks/message-selection"
import type { ChannelContent, ZernoChannel } from "@/service"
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
  PlusIcon,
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
    await service.channelList.close({ workspace, channelUrl: url })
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
    await service.channelList.close({ workspace, channelUrl: url })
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

/** For a channel opened by its link that is not in the sidebar */
function AddChannelBar({ url }: { url: AutomergeUrl }) {
  const { service, workspace } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(url, { suspense: true })
  const isMine = useDocSelector(workspace, (d) => d.channels.includes(url))
  if (isMine) return null

  return (
    <div className="flex shrink-0 items-center gap-3 border-b bg-muted/40 px-3 py-1.5 text-sm md:px-6">
      <p className="min-w-0 flex-1 text-muted-foreground">
        This channel is not in your list.
      </p>
      <Button
        size="sm"
        onClick={() => service.channelList.open({ workspace, channel })}
      >
        <PlusIcon />
        Add to my channels
      </Button>
    </div>
  )
}

interface ChannelPageProps {
  url: AutomergeUrl
  channel: ZernoChannel
  content: ChannelContent
}

/** The chat, and the notes or the channel itself next to it */
function ChannelPage({ url, channel, content }: ChannelPageProps) {
  const { ref, hasRoom } = useHasRoom<HTMLDivElement>()
  const { view: notesView } = useNotesView()
  const pane = useChannelPane()
  const isSaved = useSavedUrl() === url
  let channelView = pane.view
  if (!channelView && !notesView && hasRoom && pane.staysOpen) {
    channelView = { name: "channel" }
  }
  // Nobody to add or to look at
  if (isSaved) channelView = undefined

  return (
    <div
      ref={ref}
      className="@container/channel relative flex h-dvh w-full bg-background"
    >
      <div
        className={cn(
          "relative flex min-w-0 flex-1 flex-col",
          // Without room for both the pane covers the chat
          (notesView || channelView) && "@max-3xl/channel:invisible",
          isBoardView(notesView, content.notes) && "invisible"
        )}
      >
        <ChannelHeader
          channel={channel}
          content={content}
          isSaved={isSaved}
          isPaneOpen={!!channelView}
        />
        <AddChannelBar url={url} />
        {/* Keyed so the refs never carry one channel's state into another */}
        <MessageEditingProvider key={url} channelUrl={url}>
          <MessageSelectionProvider>
            <ChannelMessageList
              selectedChannelUrl={url}
              selectedChannel={channel}
              content={content}
            />
            <SelectionBar url={url}>
              <Suspense fallback={<ChannelInputSkeleton />}>
                <ChannelInput selectedChannelUrl={url} />
              </Suspense>
            </SelectionBar>
          </MessageSelectionProvider>
        </MessageEditingProvider>
      </div>
      {notesView && (
        <NotesPane
          key={`notes-${url}`}
          channelUrl={url}
          notes={content.notes}
          view={notesView}
        />
      )}
      {channelView && (
        <ChannelPane key={`channel-${url}`} url={url} view={channelView} />
      )}
    </div>
  )
}

export function App() {
  const { service } = useAppContext()
  const selectedChannelUrl = useSelectedChannelUrl()
  const [selectedChannel] = useDocument<ZernoChannel>(selectedChannelUrl, {
    suspense: false,
  })
  const state = useDocumentProgress(selectedChannelUrl)
  const power = usePower(selectedChannelUrl)
  const content = useChannelContent(selectedChannelUrl)
  useFollowLink(selectedChannelUrl)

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
      ) : service.channels.documents.status(selectedChannel) === "newer" ? (
        <UpdateToOpenChannel />
      ) : !content ? (
        <ChannelSkeleton />
      ) : (
        <ChannelPage
          url={selectedChannelUrl}
          channel={selectedChannel}
          content={content}
        />
      )}
    </Layout>
  )
}

export default App
