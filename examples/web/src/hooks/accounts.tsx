import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react"
import type { AutomergeUrl } from "zerno-core"
import {
  useDocHandles,
  useDocSelector,
  useDocuments,
  useKeyhive,
  useKeyhiveVersion,
  useZerno,
} from "zerno-react"

import { useAppContext } from "@/app-context"
import { useChannelContents } from "@/hooks/channels"
import { detectDevice } from "@/lib/device"
import {
  readProfile,
  type DeviceKind,
  type ZernoChannel,
  type ZernoContact,
  type ZernoProfile,
} from "@/service"
import { shortId } from "@/utilities"

const NO_ACCOUNTS: string[] = []
const NO_OWNERS = new Map<string /* Device */, string /* Account id */>()

const ProfilesContext = createContext<
  Map<string /* Account id */, ZernoProfile>
>(new Map())
const DeviceOwnersContext = createContext(NO_OWNERS)
const DeviceKindsContext = createContext<Record<string, DeviceKind>>({})

/** The profiles of everyone in your channels */
export function ProfilesProvider({ children }: { children: React.ReactNode }) {
  const { workspace, account } = useAppContext()
  const ownUrl = useDocSelector(workspace, (d) => d.profileUrl)
  const channelUrls = useDocSelector(workspace, (d) => d.channelUrls)
  const contents = useChannelContents(channelUrls)

  const profileUrls = useMemo(() => {
    const profileUrls = new Map<string /* Account id */, AutomergeUrl>()
    profileUrls.set(account, ownUrl)
    for (const { profiles } of contents.values()) {
      for (const [id, url] of Object.entries(profiles)) {
        if (!profileUrls.has(id)) profileUrls.set(id, url)
      }
    }
    return profileUrls
  }, [ownUrl, account, contents])
  const [docs] = useDocuments<ZernoProfile>([...profileUrls.values()], {
    suspense: false,
  })

  const kinds = useMemo(() => {
    const kinds: Record<string /* Device id */, DeviceKind> = {}
    for (const content of contents.values()) Object.assign(kinds, content.kinds)
    return kinds
  }, [contents])

  const profiles = useMemo(() => {
    const profiles = new Map<string, ZernoProfile>()
    for (const [id, url] of profileUrls) {
      const doc = docs.get(url)
      if (doc) profiles.set(id, readProfile(doc))
    }
    return profiles
  }, [profileUrls, docs])

  return (
    <ProfilesContext.Provider value={profiles}>
      <DeviceOwnersContext.Provider value={useOwners()}>
        <DeviceKindsContext.Provider value={kinds}>
          {children}
        </DeviceKindsContext.Provider>
      </DeviceOwnersContext.Provider>
    </ProfilesContext.Provider>
  )
}

function useOwners() {
  const zerno = useZerno()
  const { account } = useAppContext()
  const addressBook = useChannelAccounts()

  const collect = useCallback(async () => {
    const owners = new Map<string, string>()
    for (const id of new Set([account, ...addressBook])) {
      for (const device of await zerno.accounts.devices(id)) {
        owners.set(device, id)
      }
    }
    return owners
  }, [zerno, account, addressBook])
  return useKeyhive(collect, NO_OWNERS)
}

/* eslint-disable react-refresh/only-export-components */

// MARK: Profiles

export function useProfiles() {
  return useContext(ProfilesContext)
}

/** What the account tells about itself, `undefined` until it is known */
export function useProfile(id: string): ZernoProfile | undefined {
  return useProfiles().get(id)
}

/** Whose device it is: the sender of a signal is a device */
export function useDeviceOwners() {
  return useContext(DeviceOwnersContext)
}

/** The kinds of the devices whose accounts show them */
export function useDeviceKinds() {
  return useContext(DeviceKindsContext)
}

/** The name you gave someone, or the one they chose, or their short id */
export function useNames(): (id: string) => string {
  const { workspace } = useAppContext()
  const contacts = useDocSelector(workspace, (d) => d.contacts)
  const profiles = useProfiles()
  return useCallback(
    (id) => contacts[id]?.name ?? profiles.get(id)?.name ?? shortId(id),
    [contacts, profiles]
  )
}

/** What you wrote down about this account */
export function useContact(id: string): ZernoContact | undefined {
  const { workspace } = useAppContext()
  return useDocSelector(workspace, (d) => d.contacts[id])
}

// MARK: useChannelAccounts

/** Account ids of everyone in your channels */
export function useChannelAccounts(): string[] {
  const zerno = useZerno()
  const { workspace } = useAppContext()
  const channelUrls = useDocSelector(workspace, (d) => d.channelUrls)
  const [channels] = useDocuments<ZernoChannel>(channelUrls, {
    suspense: false,
  })
  // A string, so nothing starts again while the groups are the same
  const groups = useMemo(() => {
    const groups = new Set<string>()
    for (const channel of channels.values()) groups.add(channel.group)
    return [...groups].join(" ")
  }, [channels])

  const collect = useCallback(async () => {
    const ids = new Set<string>()
    for (const group of groups.split(" ").filter(Boolean)) {
      for (const member of await zerno.groups.members(group)) {
        ids.add(member.id)
      }
    }
    return [...ids]
  }, [zerno, groups])
  return useKeyhive(collect, NO_ACCOUNTS)
}

// MARK: useShareProfile

/**
 * Keeps your profile with the people in your channels while the app is open:
 * adds it to the channels that do not have it, and moves your online signal
 * once someone is gone from all of them
 */
export function useShareProfile() {
  const { workspace, service } = useAppContext()
  const version = useKeyhiveVersion()
  const profileUrl = useDocSelector(workspace, (d) => d.profileUrl)
  const isKindShown = useDocSelector(workspace, (d) => d.privacy.device)
  const kind = useDocSelector(
    workspace,
    (d) => d.devices[service.zerno.identity.id]?.kind
  )
  const channelUrls = useDocSelector(workspace, (d) => d.channelUrls)
  const handles = useDocHandles<ZernoChannel>(channelUrls, { suspense: false })
  const channels = useMemo(
    () => [...handles.values()].filter((handle) => handle !== undefined),
    [handles]
  )
  // One run at a time, or two of them add the profile twice
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    queue.current = queue.current
      .then(async () => {
        for (const channel of channels) {
          if (!service.channels.isCurrent(channel.fullDoc())) continue
          await service.profiles.share({ workspace, channel })
        }
        await service.profiles.settleAudience({
          workspace,
          groups: channels.map((channel) => channel.fullDoc().group),
        })
      })
      .catch((e) => console.error("Could not share your profile", e))
  }, [service, workspace, profileUrl, isKindShown, kind, channels, version])
}

// MARK: useMarkDevice

const MARK_MS = 10 * 60_000

/** Other devices show when this one was last online */
export function useMarkDevice() {
  const { workspace, service } = useAppContext()
  useEffect(() => {
    const mark = () => {
      if (document.hidden) return
      service.workspaces
        .markDevice({ workspace, ...detectDevice() })
        .catch(console.error)
    }
    mark()
    const timer = setInterval(mark, MARK_MS)
    document.addEventListener("visibilitychange", mark)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", mark)
    }
  }, [service, workspace])
}
