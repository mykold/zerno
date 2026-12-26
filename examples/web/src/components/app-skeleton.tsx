import { ChannelSkeleton } from "@/app"
import { HomeSkeleton } from "@/components/home"
import Layout from "@/components/layout"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  useSidebar,
} from "@/components/ui/sidebar"
import { ChannelItemSkeleton } from "@/components/sidebar/channels"

// Mirrors AppSidebar, so the layout does not jump once the app is ready
function SidebarSkeleton({ isChannel }: { isChannel: boolean }) {
  const { isMobile } = useSidebar()
  const isInline = isMobile && !isChannel

  let collapsible: "none" | "icon" = "icon"
  if (isInline) collapsible = "none"

  return (
    <Sidebar collapsible={collapsible} className="max-md:h-dvh max-md:w-full">
      <SidebarHeader className="flex h-12 shrink-0 flex-row items-center border-b px-2">
        <p className="truncate text-base font-semibold group-data-[collapsible=icon]:hidden">
          zerno-web
        </p>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {[0, 1, 2, 3, 4].map((i) => (
              <ChannelItemSkeleton key={i} />
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  )
}

/** Shown until the app can render, in place of a loading screen */
export function AppSkeleton() {
  // No router yet, so the location is read directly
  const isChannel = location.pathname.startsWith("/channels/")

  let main = <HomeSkeleton />
  if (isChannel) main = <ChannelSkeleton />

  return (
    <Layout sidebar={<SidebarSkeleton isChannel={isChannel} />}>{main}</Layout>
  )
}
