import { toast } from "sonner"
import { Navigate, Route, Routes } from "react-router"
import { useSelectedChannelUrl } from "@/hooks/navigation"
import { isValidAutomergeUrl } from "@automerge/automerge-repo"

import { App } from "./app"

function RootRoute() {
  return <Navigate to="/" replace />
}

function ChannelRoute() {
  const selectedChannelUrl = useSelectedChannelUrl()

  if (!isValidAutomergeUrl(selectedChannelUrl)) {
    toast.error("Invalid Automerge URL", { id: "invalid-automerge-url" })
    return <RootRoute />
  }

  return <App />
}

export function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<App />} />
      <Route path="/channels/:channel" element={<ChannelRoute />} />
      <Route path="*" element={<RootRoute />} />
    </Routes>
  )
}
