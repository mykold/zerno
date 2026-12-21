import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import type { AutomergeUrl } from "zerno-core"
import { useDocSelector, useKeyhiveVersion, useZerno } from "zerno-react"

import { useAppContext } from "@/app-context"
import { linkedCode } from "@/lib/device-link"
import { openedInvite, type InviteLink } from "@/lib/invite-link"
import { onOpenFromOtherTab } from "@/lib/other-tab"
import type { Service, ZernoChannel } from "@/service"

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange)
  return () => window.removeEventListener("hashchange", onChange)
}

function forgetLink() {
  history.replaceState(history.state, "", location.pathname + location.search)
  window.dispatchEvent(new HashChangeEvent("hashchange"))
}

// MARK: Links to this app

export function useOpenPath() {
  const navigate = useNavigate()
  return useCallback(
    (path: string) => {
      navigate(path)
      // The router does not fire it, and invites are read from the hash
      window.dispatchEvent(new HashChangeEvent("hashchange"))
    },
    [navigate]
  )
}

/** Opens what a clicked notification or a link in another tab leads to */
export function useOpenedPaths() {
  const openPath = useOpenPath()

  useEffect(() => {
    // Sent by sw.js
    const onMessage = ({ data }: MessageEvent) => {
      if (data?.type === "open") openPath(data.path)
    }
    navigator.serviceWorker?.addEventListener("message", onMessage)
    const stop = onOpenFromOtherTab(openPath)
    return () => {
      navigator.serviceWorker?.removeEventListener("message", onMessage)
      stop()
    }
  }, [openPath])
}

// MARK: Device links

/** The device code of an opened device link, until it is handled */
export function useLinkedCode(): [string | undefined, () => void] {
  const code = useSyncExternalStore(subscribe, linkedCode)
  return [code, forgetLink]
}

export function useLinkedWorkspace(service: Service): AutomergeUrl | undefined {
  const [url, setUrl] = useState<AutomergeUrl>()

  useEffect(() => {
    const checked = new Set<AutomergeUrl>()
    let isMounted = true
    let isRunning = false
    let isQueued = false

    const check = async () => {
      if (isRunning) {
        isQueued = true
        return
      }
      isRunning = true
      do {
        isQueued = false
        const found = await service.workspaces.findLinked(checked)
        if (found && isMounted) setUrl(found)
      } while (isQueued && isMounted)
      isRunning = false
    }

    check()
    const unsubscribe = service.zerno.onKeyhiveChange(check)
    return () => {
      isMounted = false
      unsubscribe()
    }
  }, [service])

  return url
}

// MARK: Invite links

/** The invite of an opened invite link, until it is handled */
export function useInviteLink(): [InviteLink | undefined, () => void] {
  const hash = useSyncExternalStore(subscribe, () => location.hash)
  const opened = useMemo(() => {
    try {
      return { invite: openedInvite(hash) }
    } catch {
      return { isInvalid: true }
    }
  }, [hash])

  useEffect(() => {
    if (!opened.isInvalid) return
    toast.error("Invalid invite link")
    forgetLink()
  }, [opened])

  return [opened.invite, forgetLink]
}

/**
 * Settles the invites this account created while the app is open: revokes
 * the used and expired ones
 */
export function useSettleInvites() {
  const zerno = useZerno()
  const { workspace, service } = useAppContext()
  const links = useDocSelector(workspace, (d) => d.invites)
  const version = useKeyhiveVersion()
  const [now, setNow] = useState(Date.now)
  // One run at a time, or two of them revoke the same invite
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    const invites = []
    for (const link of Object.values(links ?? {})) {
      invites.push(openedInvite(new URL(link).hash)!)
    }
    const channels = new Set(invites.map((invite) => invite.channel))

    queue.current = queue.current
      .then(async () => {
        for (const url of channels) {
          const channel = await zerno.documents.find<ZernoChannel>(url)
          await service.channels.settleInvites({ workspace, channel })
        }
      })
      .catch((e) => console.error("Could not settle invites", e))

    let next = Infinity
    for (const invite of invites) {
      if (invite.expires && invite.expires < next) next = invite.expires
    }
    if (next === Infinity) return
    const timer = setTimeout(() => setNow(Date.now()), next - Date.now())
    return () => clearTimeout(timer)
  }, [zerno, service, workspace, links, version, now])
}
