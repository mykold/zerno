import { UsersIcon } from "lucide-react"

import { AccountAvatar } from "@/components/account-avatar"
import { AccountName, ProfileContent } from "@/components/account-name"
import { AccountStatus } from "@/components/account-status"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { useOnlineGroups, usePeople } from "@/hooks/presence"

// MARK: PeopleColumn

/** Next to the recent channels, or under them when there is no room */
export function PeopleColumn() {
  const people = usePeople()
  if (!people) return <PeopleColumnSkeleton />
  if (people.length === 0) return null

  return (
    <PeopleFrame>
      <PeopleList people={people} />
    </PeopleFrame>
  )
}

function PeopleFrame({ children }: { children: React.ReactNode }) {
  return (
    <section
      aria-labelledby="home-people"
      className="shrink-0 px-6 pb-10 @4xl/page:sticky @4xl/page:top-0 @4xl/page:h-dvh @4xl/page:w-72 @4xl/page:overflow-y-auto @4xl/page:border-l @4xl/page:px-4 @4xl/page:pt-10"
    >
      <div className="mx-auto max-w-4xl">
        <h2 id="home-people" className="text-lg font-semibold">
          People
        </h2>
        {children}
      </div>
    </section>
  )
}

export function PeopleColumnSkeleton() {
  return (
    <PeopleFrame>
      <div className="mt-3 flex flex-col gap-4">
        {[0, 1, 2].map((i) => (
          <span key={i} className="flex items-center gap-2.5">
            <Skeleton className="size-8 rounded-full" />
            <Skeleton className="h-3.5 w-1/2" />
          </span>
        ))}
      </div>
    </PeopleFrame>
  )
}

// MARK: PeopleItem

/** On phones, where the channel list takes the place of the recent channels */
export function PeopleItem() {
  const people = usePeople()
  if (!people || people.length === 0) return null

  return (
    <SidebarMenuItem>
      <Dialog>
        <DialogTrigger asChild>
          <SidebarMenuButton className="hover:bg-sidebar-accent">
            <UsersIcon />
            People
          </SidebarMenuButton>
        </DialogTrigger>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>People</DialogTitle>
            <DialogDescription className="sr-only">
              Everyone in your channels
            </DialogDescription>
          </DialogHeader>
          <div className="-mx-2 max-h-[70dvh] min-w-0 overflow-y-auto px-2">
            <PeopleList people={people} />
          </div>
        </DialogContent>
      </Dialog>
    </SidebarMenuItem>
  )
}

// MARK: PeopleList

function PeopleList({ people }: { people: { id: string }[] }) {
  const groups = useOnlineGroups(people, "Everyone")

  return groups.map(({ title, members }) => (
    <div key={title} role="group" aria-label={title} className="mt-2">
      <h3 className="text-xs text-muted-foreground">
        {title}, {members.length}
      </h3>
      <ul>
        {members.map(({ id }) => (
          <li key={id}>
            <PersonRow id={id} />
          </li>
        ))}
      </ul>
    </div>
  ))
}

function PersonRow({ id }: { id: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
        >
          <AccountAvatar id={id} className="size-8" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm leading-5">
              <AccountName id={id} />
            </span>
            <AccountStatus id={id} />
          </span>
        </button>
      </DialogTrigger>
      <ProfileContent id={id} />
    </Dialog>
  )
}
