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
import { useDocSelector, useKeyhiveVersion } from "zerno-react"

import { useAppContext } from "@/app-context"
import { pathInApp } from "@/lib/channel-link"
import { desktop } from "@/lib/desktop"
import { linkedCode } from "@/lib/device-link"
import { openedInvite, type InviteLink } from "@/lib/invite-link"
import { onOpenFromOtherTab } from "@/lib/other-tab"
import { isThemeHash, openedTheme } from "@/lib/theme-link"
import type { Service, ZernoTheme } from "@/service"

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
      // A theme shows on what is open now
      const isTheme = path.startsWith("/") && isThemeHash(path.slice(1))
      navigate(isTheme ? path.slice(1) : path)
      // The router does not fire it, and invites are read from the hash
      window.dispatchEvent(new HashChangeEvent("hashchange"))
    },
    [navigate]
  )
}

/** Opens a link in place, or in a new tab when it leads elsewhere */
export function useOpenLink() {
  const openPath = useOpenPath()
  return useCallback(
    (href: string) => {
      const path = pathInApp(href)
      if (path) openPath(path)
      else window.open(href, "_blank", "noopener,noreferrer")
    },
    [openPath]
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
    const stops = [onOpenFromOtherTab(openPath), desktop.on("open", openPath)]
    return () => {
      navigator.serviceWorker?.removeEventListener("message", onMessage)
      for (const stop of stops) stop()
    }
  }, [openPath])
}

// MARK: Device links

/** The device code of an opened device link, until it is handled */
export function useLinkedCode(): [string | undefined, () => void] {
  const code = useSyncExternalStore(subscribe, linkedCode)
  return [code, forgetLink]
}

export function useLinkedWorkspace(
  service: Service,
  onLinked: (workspaceUrl: AutomergeUrl) => void
) {
  useEffect(() => {
    const abort = new AbortController()
    service.workspaces.findLinked(abort.signal).then(onLinked, (e: Error) => {
      if (abort.signal.aborted) return
      toast.error("Could not link this device", { description: e.message })
    })
    return () => abort.abort()
  }, [service, onLinked])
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

// MARK: Theme links

/** The theme of an opened theme link, until it is handled */
export function useThemeLink(): [ZernoTheme | undefined, () => void] {
  const hash = useSyncExternalStore(subscribe, () => location.hash)
  const opened = useMemo(() => {
    try {
      return { theme: openedTheme(hash) }
    } catch {
      return { isInvalid: true }
    }
  }, [hash])

  useEffect(() => {
    if (!opened.isInvalid) return
    toast.error("Invalid theme link")
    forgetLink()
  }, [opened])

  return [opened.theme, forgetLink]
}

// MARK: useSettleInvites

/**
 * Settles the invites this account created while the app is open: revokes
 * the used and expired ones
 */
export function useSettleInvites() {
  const { workspace, service } = useAppContext()
  const links = useDocSelector(workspace, (d) => d.invites)
  const version = useKeyhiveVersion()
  const [now, setNow] = useState(Date.now)
  // One run at a time, or two of them revoke the same invite
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    const invites = []
    for (const link of Object.values(links)) {
      invites.push(openedInvite(new URL(link).hash)!)
    }
    const channelUrls = new Set(invites.map((invite) => invite.channelUrl))

    queue.current = queue.current
      .then(async () => {
        for (const channelUrl of channelUrls) {
          const channel = await service.channels.find(channelUrl)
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
  }, [service, workspace, links, version, now])
}
