import { useEffect } from "react"
import { Navigate, Outlet, Route, Routes } from "react-router"
import { toast } from "sonner"

import { Home } from "@/components/home"
import { RECENT_PATH, useSelectedChannelUrl } from "@/hooks/navigation"
import { App, Channel } from "./app"

function BrokenLink() {
  useEffect(() => {
    toast.error("This link leads to no channel", { id: "broken-link" })
  }, [])
  return <Navigate to="/" replace />
}

function ChannelRoute() {
  const channelUrl = useSelectedChannelUrl()
  if (!channelUrl) return <BrokenLink />
  return (
    <>
      <Channel channelUrl={channelUrl} />
      <Outlet />
    </>
  )
}

/** They change what the channel shows, `parseChannelPath` tells what that is */
const IN_CHANNEL = [
  "messages/:messageId",
  "notes",
  "notes/deleted",
  "notes/:noteUrl",
  "details",
  "details/:view",
  "details/members/:memberId",
  "details/invites/:inviteId",
]

/** Every address of the app */
export function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<App />}>
        <Route index element={<Home />} />
        <Route path={RECENT_PATH} element={<Home />} />
        <Route path="channels/:channelUrl" element={<ChannelRoute />}>
          <Route index element={null} />
          {IN_CHANNEL.map((path) => (
            <Route key={path} path={path} element={null} />
          ))}
          <Route path="*" element={<Navigate to=".." replace />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
