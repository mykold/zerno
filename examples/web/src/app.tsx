import type { AutomergeUrl } from "zerno-core"
import {
  useDocHandle,
  useDocSelector,
  useDocument,
  useDocumentProgress,
  usePower,
} from "zerno-react"

import Layout from "@/components/layout"
import {
  isBoardView,
  useDetails,
  useNotesView,
  useSelectedChannelUrl,
  useThemeEditing,
} from "@/hooks/navigation"
import { QuickSearch } from "@/components/quick-search"
import { ShortcutsDialog } from "@/components/shortcuts-dialog"
import { AppSidebar } from "@/components/sidebar/app-sidebar"
import { ChannelHeader } from "@/components/channel/header"
import { ChannelPane } from "@/components/channel/channel-pane"
import {
  ChannelMessageList,
  ChannelMessageListSkeleton,
} from "@/components/chat/list"
import { ComposerSkeleton } from "@/components/channel/composer"
import { EmojiCodes } from "@/components/emoji-codes"
import { ChannelInput } from "@/components/channel/input"
import { UpdateToOpenChannel } from "@/components/update-app"
import { SelectionBar } from "@/components/channel/selection-bar"
import { NextEvent } from "@/components/events/next-event"
import { ThemeEditor } from "@/components/settings/theme-editor"
import { ThemeOffer } from "@/components/settings/theme-offer"
import { NotesPane } from "@/components/notes/notes-pane"
import {
  useChannelContent,
  useCloseChannel,
  useFollowLink,
  useSavedUrl,
} from "@/hooks/channels"
import { MessageEditingProvider } from "@/hooks/message-editing"
import { useStartReadingNotes } from "@/hooks/notes"
import { MessageSelectionProvider } from "@/hooks/message-selection"
import type { ChannelContent, ZernoChannel } from "@/service"
import { onSettingsChange, settings } from "@/settings"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"
import { CLOSE_CHANNEL } from "@/components/close-channel"
import { useAppContext } from "@/app-context"
import { PlusIcon, ShieldOffIcon, ShieldQuestionIcon } from "lucide-react"
import { Fragment, Suspense, useSyncExternalStore } from "react"
import { Outlet } from "react-router"
import { cn } from "cn"

export function ChannelSkeleton() {
  return (
    <div className="flex h-(--app-height) w-full flex-col bg-background">
      <div className="flex h-12 shrink-0 items-center border-b px-3 md:px-6">
        <SidebarTrigger className="md:hidden" />
      </div>
      <ChannelMessageListSkeleton />
      <ComposerSkeleton />
    </div>
  )
}

interface ChannelClosedProps {
  channelUrl: AutomergeUrl
  icon: React.ReactNode
  title: string
  description: string
}

/** For a channel in the sidebar that does not open */
function ChannelClosed({
  channelUrl,
  icon,
  title,
  description,
}: ChannelClosedProps) {
  const closeChannel = useCloseChannel()

  return (
    <div className="flex h-(--app-height) w-full flex-col bg-background">
      <div className="flex h-12 shrink-0 items-center border-b px-3 md:px-6">
        <SidebarTrigger className="md:hidden" />
      </div>
      <Empty className="w-full flex-1">
        <EmptyHeader className="max-w-md">
          <EmptyMedia variant="icon" className="size-10 [&_svg]:size-5">
            {icon}
          </EmptyMedia>
          <EmptyTitle className="text-lg">{title}</EmptyTitle>
          <EmptyDescription className="text-sm">{description}</EmptyDescription>
        </EmptyHeader>
        <Button
          variant="destructive"
          size="sm"
          onClick={() => closeChannel({ channelUrl })}
        >
          <CLOSE_CHANNEL.icon />
          {CLOSE_CHANNEL.label}
        </Button>
      </Empty>
    </div>
  )
}

/** For a channel opened by its link that is not in the sidebar */
function AddChannelBar({ channelUrl }: { channelUrl: AutomergeUrl }) {
  const { service, workspace } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(channelUrl, { suspense: true })
  const isMine = useDocSelector(workspace, (d) =>
    d.channelUrls.includes(channelUrl)
  )
  if (isMine) return null

  return (
    <div className="flex shrink-0 items-center gap-3 border-b bg-muted px-3 py-1.5 text-sm md:px-6">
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
  channelUrl: AutomergeUrl
  channel: ZernoChannel
  content: ChannelContent
}

/** The chat, and the notes or the channel itself next to it */
function ChannelPage({ channelUrl, channel, content }: ChannelPageProps) {
  const { view: notesView } = useNotesView()
  const details = useDetails(channelUrl)
  const isSaved = useSavedUrl() === channelUrl
  useStartReadingNotes(channelUrl)
  // Nobody to add or to look at
  const detailsView = isSaved ? undefined : details.view

  return (
    <div className="@container/channel relative flex h-(--app-height) w-full bg-background">
      <div
        className={cn(
          "relative flex min-w-0 flex-1 flex-col chat-fill",
          // Without room for both the pane covers the chat
          (notesView || detailsView) && "@max-3xl/channel:invisible",
          isBoardView(notesView, content.notes) && "invisible"
        )}
      >
        <ChannelHeader
          channelUrl={channelUrl}
          channel={channel}
          isSaved={isSaved}
        />
        <AddChannelBar channelUrl={channelUrl} />
        <NextEvent channelUrl={channelUrl} notes={content.notes} />
        {/* Keyed so the refs never carry one channel's state into another */}
        <MessageEditingProvider key={channelUrl} channelUrl={channelUrl}>
          <MessageSelectionProvider>
            <ChannelMessageList
              channelUrl={channelUrl}
              channel={channel}
              content={content}
            />
            <SelectionBar channelUrl={channelUrl}>
              <Suspense fallback={<ComposerSkeleton />}>
                <ChannelInput channelUrl={channelUrl} />
              </Suspense>
            </SelectionBar>
          </MessageSelectionProvider>
        </MessageEditingProvider>
      </div>
      {notesView && (
        <NotesPane
          key={`notes-${channelUrl}`}
          channelUrl={channelUrl}
          notes={content.notes}
          view={notesView}
        />
      )}
      {detailsView && (
        <ChannelPane
          key={`channel-${channelUrl}`}
          channelUrl={channelUrl}
          invites={content.invites}
          view={detailsView}
        />
      )}
    </div>
  )
}

/** The channel, or why it does not show yet */
export function Channel({ channelUrl }: { channelUrl: AutomergeUrl }) {
  const { service } = useAppContext()
  const [channel] = useDocument<ZernoChannel>(channelUrl, { suspense: false })
  const state = useDocumentProgress(channelUrl)
  const power = usePower(channelUrl)
  const content = useChannelContent(channelUrl)

  if (!channel && power === null) {
    // A removed member's device cannot open it again after a reload
    return (
      <ChannelClosed
        channelUrl={channelUrl}
        icon={<ShieldOffIcon />}
        title="No access"
        description="You have no power over this channel. If you were removed from it, this device can no longer open its messages."
      />
    )
  }
  if (!channel && state === "unavailable") {
    return (
      <ChannelClosed
        channelUrl={channelUrl}
        icon={<ShieldQuestionIcon />}
        title="Channel unavailable"
        description="It appears once it syncs and you have power over it."
      />
    )
  }
  if (!channel) return <ChannelSkeleton />
  if (service.channels.documents.status(channel) === "newer") {
    return <UpdateToOpenChannel />
  }
  if (!content) return <ChannelSkeleton />
  return (
    <ChannelPage channelUrl={channelUrl} channel={channel} content={content} />
  )
}

export function App() {
  const selectedChannelUrl = useSelectedChannelUrl()
  useFollowLink(selectedChannelUrl)
  const themeEditing = useThemeEditing()
  const dateFormat = useSyncExternalStore(
    onSettingsChange,
    () => `${settings.dateOrder} ${settings.clock}`
  )

  return (
    <Layout sidebar={<AppSidebar />}>
      {/* Every date on the page is written again when their format changes */}
      <Fragment key={dateFormat}>
        <Outlet />
      </Fragment>
      <QuickSearch />
      <ShortcutsDialog />
      <EmojiCodes />
      {themeEditing ? (
        <ThemeEditor key={themeEditing.id} editing={themeEditing} />
      ) : (
        <ThemeOffer />
      )}
    </Layout>
  )
}
