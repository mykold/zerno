import { useEffect } from "react"
import { Navigate, Route, Routes } from "react-router"
import { isValidAutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"

import { useSelectedChannelUrl } from "@/hooks/navigation"
import { CHANNEL_ROUTE } from "@/lib/channel-link"
import { App } from "./app"

function RootRoute() {
  return <Navigate to="/" replace />
}

function BrokenLink() {
  useEffect(() => {
    toast.error("This link leads to no channel", { id: "broken-link" })
  }, [])
  return <RootRoute />
}

function ChannelRoute() {
  const channelUrl = useSelectedChannelUrl()
  if (!isValidAutomergeUrl(channelUrl)) return <BrokenLink />
  return <App />
}

export function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<App />} />
      <Route path={CHANNEL_ROUTE} element={<ChannelRoute />} />
      <Route path="*" element={<RootRoute />} />
    </Routes>
  )
}
