import { ChannelSkeleton } from "@/app"
import { HomeSkeleton } from "@/components/home"
import Layout from "@/components/layout"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { ChannelItemSkeleton } from "@/components/sidebar/channels"
import { SettingsItem } from "@/components/sidebar/settings-item"
import { Skeleton } from "@/components/ui/skeleton"
import { RECENT_PATH } from "@/hooks/navigation"
import { cn } from "cn"

// Mirrors AppSidebar, so the layout does not jump once the app is ready
function SidebarSkeleton({ isChannelList }: { isChannelList: boolean }) {
  const { isMobile } = useSidebar()
  const isInline = isMobile && isChannelList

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
      {/* The settings can fix what keeps the app from loading */}
      <SidebarFooter className="bg-sidebar-accent/50 p-2">
        <SidebarMenu className="flex-row items-center gap-1 group-data-[collapsible=icon]:flex-col">
          <SidebarMenuItem className="flex h-11 min-w-0 flex-1 items-center gap-2.5 px-2 group-data-[collapsible=icon]:p-1">
            <Skeleton className="size-8 shrink-0 rounded-full" />
            <Skeleton className="h-3.5 w-24 group-data-[collapsible=icon]:hidden" />
          </SidebarMenuItem>
          <SettingsItem />
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

/** Shown until the app can render, in place of a loading screen */
export function AppSkeleton() {
  // No router yet, so the location is read directly
  const isChannel = location.pathname.startsWith("/channels/")

  // Only on phones, see `useIsChannelList`
  const isChannelList = !isChannel && location.pathname !== RECENT_PATH

  let main = (
    <div className={cn(isChannelList && "max-md:hidden")}>
      <HomeSkeleton />
    </div>
  )
  if (isChannel) main = <ChannelSkeleton />

  return (
    <Layout
      sidebar={<SidebarSkeleton isChannelList={isChannelList} />}
      hasAccount={false}
    >
      {main}
    </Layout>
  )
}
