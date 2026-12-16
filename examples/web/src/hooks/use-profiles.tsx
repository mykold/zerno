import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react"
import type { AutomergeUrl } from "zerno-core"
import {
  toHex,
  useDocSelector,
  useDocuments,
  useKeyhiveVersion,
  useZerno,
} from "zerno-react"

import { useAppContext } from "@/app-context"
import { useAddressBook } from "@/hooks/use-address-book"
import { readProfile, type ZernoChannel, type ZernoProfile } from "@/service"
import { shrinkIdentifier } from "@/utilities"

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
  const [channels] = useDocuments<ZernoChannel>(channelUrls, {
    suspense: false,
  })

  const urls = useMemo(() => {
    const urls = new Map<string /* Account id */, AutomergeUrl>()
    if (mine) urls.set(account, mine)
    for (const channel of channels.values()) {
      for (const [id, url] of Object.entries(channel.profiles ?? {})) {
        if (!urls.has(id)) urls.set(id, url)
      }
    }
    return urls
  }, [mine, account, channels])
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
  const addressBook = useAddressBook()
  const [owners, setOwners] = useState(new Map<string, string>())

  useEffect(() => {
    let isMounted = true
    const collect = async () => {
      const owners = new Map<string, string>()
      for (const id of new Set([account, ...addressBook])) {
        const found = await zerno.accounts.find(id)
        for (const device of await zerno.accounts.devices(found)) {
          owners.set(toHex(device.toBytes()), id)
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

// MARK: Hooks

/* eslint-disable react-refresh/only-export-components */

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
    (id) =>
      contacts[id]?.name ?? profiles.get(id)?.name ?? shrinkIdentifier(id),
    [contacts, profiles]
  )
}
