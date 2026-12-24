import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import type { AutomergeUrl } from "zerno-core"
import {
  useDocHandles,
  useDocSelector,
  useDocuments,
  useKeyhiveVersion,
  useZerno,
} from "zerno-react"

import { useAppContext } from "@/app-context"
import { useChannelContents } from "@/hooks/channels"
import { detectDevice } from "@/lib/device"
import {
  readProfile,
  type ZernoChannel,
  type ZernoContact,
  type ZernoProfile,
} from "@/service"
import { shortId } from "@/utilities"

const ProfilesContext = createContext<
  Map<string /* Account id */, ZernoProfile>
>(new Map())
const DeviceOwnersContext = createContext<
  Map<string /* Device */, string /* Account id */>
>(new Map())

/** The profiles of everyone in your channels */
export function ProfilesProvider({ children }: { children: React.ReactNode }) {
  const { workspace, account } = useAppContext()
  const mine = useDocSelector(workspace, (d) => d.profile)
  const channelUrls = useDocSelector(workspace, (d) => d.channels)
  const contents = useChannelContents(channelUrls)

  const urls = useMemo(() => {
    const urls = new Map<string /* Account id */, AutomergeUrl>()
    if (mine) urls.set(account, mine)
    for (const { profiles } of contents.values()) {
      for (const [id, url] of Object.entries(profiles)) {
        if (!urls.has(id)) urls.set(id, url)
      }
    }
    return urls
  }, [mine, account, contents])
  const [docs] = useDocuments<ZernoProfile>([...urls.values()], {
    suspense: false,
  })

  const profiles = useMemo(() => {
    const profiles = new Map<string, ZernoProfile>()
    for (const [id, url] of urls) {
      const doc = docs.get(url)
      if (doc) profiles.set(id, readProfile(doc))
    }
    return profiles
  }, [urls, docs])

  return (
    <ProfilesContext.Provider value={profiles}>
      <DeviceOwnersContext.Provider value={useOwners()}>
        {children}
      </DeviceOwnersContext.Provider>
    </ProfilesContext.Provider>
  )
}

function useOwners() {
  const zerno = useZerno()
  const version = useKeyhiveVersion()
  const { account } = useAppContext()
  const addressBook = useChannelAccounts()
  const [owners, setOwners] = useState(new Map<string, string>())

  useEffect(() => {
    let isMounted = true
    const collect = async () => {
      const owners = new Map<string, string>()
      for (const id of new Set([account, ...addressBook])) {
        for (const device of await zerno.accounts.devices(id)) {
          owners.set(device, id)
        }
        if (!isMounted) return
      }
      setOwners((current) => {
        const isSame =
          current.size === owners.size &&
          [...owners].every(([device, id]) => current.get(device) === id)
        return isSame ? current : owners
      })
    }
    collect().catch(console.error)
    return () => {
      isMounted = false
    }
  }, [zerno, version, account, addressBook])

  return owners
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

/** What you wrote down about this identifier */
export function useContact(id: string): ZernoContact | undefined {
  const { workspace } = useAppContext()
  return useDocSelector(workspace, (d) => d.contacts[id])
}

// MARK: useChannelAccounts

/** Account ids of everyone in your channels */
export function useChannelAccounts(): string[] {
  const zerno = useZerno()
  const version = useKeyhiveVersion()
  const { workspace } = useAppContext()
  const channelUrls = useDocSelector(workspace, (d) => d.channels)
  const [channels] = useDocuments<ZernoChannel>(channelUrls, {
    suspense: false,
  })
  const [ids, setIds] = useState<string[]>([])

  // A string, so a change in a channel does not collect everyone again
  const groups = useMemo(() => {
    const groups = new Set<string>()
    for (const channel of channels.values()) groups.add(channel.group)
    return [...groups].join(" ")
  }, [channels])

  useEffect(() => {
    let isMounted = true
    const collect = async () => {
      const ids = new Set<string>()
      for (const group of groups.split(" ").filter(Boolean)) {
        for (const member of await zerno.groups.members(group)) {
          ids.add(member.id)
        }
        if (!isMounted) return
      }
      setIds([...ids])
    }
    collect().catch(console.error)
    return () => {
      isMounted = false
    }
  }, [zerno, groups, version])

  return ids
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
  const profile = useDocSelector(workspace, (d) => d.profile)
  const urls = useDocSelector(workspace, (d) => d.channels)
  const handles = useDocHandles<ZernoChannel>(urls, { suspense: false })
  const channels = useMemo(
    () => [...handles.values()].filter((handle) => handle !== undefined),
    [handles]
  )
  // One run at a time, or two of them add the profile twice
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    if (!profile) return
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
  }, [service, workspace, profile, channels, version])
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
