import { useCallback, useState, useSyncExternalStore } from "react"
import useSound from "use-sound"
import type { AutomergeUrl } from "zerno-core"
import { useDocSelector } from "zerno-react"

import { AppContextProvider, useAppContext } from "@/app-context"
import { JoinChannelDialog } from "@/components/join-channel-dialog"
import { LanguagesDialog } from "@/components/languages-dialog"
import { LinkDeviceDialog } from "@/components/link-device-dialog"
import { Onboarding, type AccountSetup } from "@/components/onboarding"
import { PrivacyDefaultsToast } from "@/components/privacy-defaults-toast"
import { Tour } from "@/components/tour"
import {
  ProfilesProvider,
  useMarkDevice,
  useShareProfile,
} from "@/hooks/accounts"
import { useChannelUrls, useReplacedChannels } from "@/hooks/channels"
import {
  useCompact,
  useEraseRemoved,
  useShareLists,
  useKeepStorage,
  useMigrateChannels,
} from "@/hooks/database"
import {
  useGiveFiles,
  useKeepFiles,
  useKeepsFiles,
  useLargeFilesLimit,
  useSaveSpace,
} from "@/hooks/large-files"
import { useInstallToast } from "@/hooks/install"
import { useOpenedPaths, useSettleInvites } from "@/hooks/links"
import {
  useJoinNotifications,
  useMessageNotifications,
  usePush,
  useTrayMenu,
} from "@/hooks/notifications"
import { OnlineProvider } from "@/hooks/presence"
import { useFollowThemes, useOwnThemeFiles } from "@/hooks/themes"
import { useVolume } from "@/hooks/volume"
import type { AccountProblem, Service } from "@/service"
import { onSettingsChange, settings } from "@/settings"

export interface AppProviderProps {
  children: React.ReactNode
  service: Service
  storageKey: string
  /** Why the account that was here does not open */
  problem?: AccountProblem
}

/** Opens the account of this device, or asks for one */
export function AppProvider({
  children,
  service,
  storageKey,
  problem: initialProblem,
}: AppProviderProps) {
  useInstallToast()
  useTrayMenu()
  const isNotified = useSyncExternalStore(
    onSettingsChange,
    () => settings.sound || settings.notifications
  )
  const keepsFiles = useKeepsFiles()
  const [problem, setProblem] = useState(initialProblem)
  const [hasSkippedPrivacy, setHasSkippedPrivacy] = useState(false)
  const [workspaceUrl, setWorkspaceUrl] = useState(() => {
    if (initialProblem) return null
    return localStorage.getItem(storageKey) as AutomergeUrl | null
  })

  const closeRemoved = useCallback(() => {
    setWorkspaceUrl(null)
    setProblem("removed")
  }, [])

  const openWorkspace = useCallback(
    (workspaceUrl: AutomergeUrl) => {
      localStorage.setItem(storageKey, workspaceUrl)
      setWorkspaceUrl(workspaceUrl)
      setProblem(undefined)
    },
    [storageKey]
  )

  const createAccount = async (setup: AccountSetup) => {
    const workspace = await service.workspaces.create(setup)
    setHasSkippedPrivacy(setup.hasSkipped ?? false)
    openWorkspace(workspace.url)
  }

  if (!workspaceUrl) {
    return (
      <Onboarding
        service={service}
        problem={problem}
        onCreate={createAccount}
        onLinked={openWorkspace}
      />
    )
  }
  return (
    <AppContextProvider
      workspaceUrl={workspaceUrl}
      service={service}
      onRemoved={closeRemoved}
    >
      <ProfilesProvider>
        <OnlineProvider>
          {children}
          <LinkDeviceDialog />
          <JoinChannelDialog />
          <LanguagesDialog />
          <Background />
          {isNotified && <MessageNotifications />}
          {hasSkippedPrivacy && <PrivacyDefaultsToast />}
          {keepsFiles && <KeepFiles />}
          <Tour />
        </OnlineProvider>
      </ProfilesProvider>
    </AppContextProvider>
  )
}

/** What the app does on its own while it is open */
function Background() {
  useKeepStorage()
  useCompact()
  useMigrateChannels()
  useEraseRemoved()
  useShareLists()
  useReplacedChannels()
  useSettleInvites()
  useGiveFiles()
  useLargeFilesLimit()
  useSaveSpace()
  useShareProfile()
  useMarkDevice()
  useJoinNotifications()
  usePush()
  useFollowThemes()
  useOwnThemeFiles()
  useOpenedPaths()
  return null
}

// MARK: KeepFiles

function KeepFiles() {
  const { workspace } = useAppContext()
  // With the one for what you save
  const channelUrls = useDocSelector(workspace, (d) => d.channelUrls)
  return channelUrls.map((channelUrl) => (
    <KeepChannelFiles key={channelUrl} channelUrl={channelUrl} />
  ))
}

function KeepChannelFiles({ channelUrl }: { channelUrl: AutomergeUrl }) {
  useKeepFiles(channelUrl)
  return null
}

// MARK: MessageNotifications

// Per channel, since on a phone the sidebar that loads them is often closed
function MessageNotifications() {
  const channelUrls = useChannelUrls()
  const { volume } = useVolume()
  const [play] = useSound("/notification.mp3", {
    interrupt: true,
    volume: volume / 100,
  })
  return channelUrls.map((channelUrl) => (
    <ChannelNotifications
      key={channelUrl}
      channelUrl={channelUrl}
      play={play}
    />
  ))
}

interface ChannelNotificationsProps {
  channelUrl: AutomergeUrl
  play: () => void
}

function ChannelNotifications({ channelUrl, play }: ChannelNotificationsProps) {
  useMessageNotifications(channelUrl, play)
  return null
}
