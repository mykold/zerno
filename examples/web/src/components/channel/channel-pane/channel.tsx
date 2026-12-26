import { useState } from "react"
import { CheckIcon, LinkIcon, PencilIcon, PlusIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import { useDocHandle, useDocument, useGroupMembers } from "zerno-react"

import { ItemTitle } from "@/components/ui/item"
import { MemberRow, type Member } from "@/components/member-row"
import { CloseChannelDialog } from "@/components/channel/close-channel-dialog"
import { useCopied } from "@/hooks/browser"
import { useOnline, useSortedMembers, useTypers } from "@/hooks/presence"
import { useRelayConnected } from "@/hooks/relay"
import { channelLink } from "@/lib/channel-link"
import { useCanManage, useCanWrite, useIsAdmin } from "@/hooks/channels"
import type { ZernoChannel } from "@/service"

import type { ViewProps } from "./index"
import { List, ListButton, PaneBody } from "./layout"

// MARK: useOnlineGroups

/** Who is here now and who is not; one group while the relay is away */
function useOnlineGroups(members: Member[]) {
  const online = useOnline()
  const isConnected = useRelayConnected()
  if (!isConnected) return [{ title: "Members", members }]

  const groups = [
    { title: "Online", members: members.filter(({ id }) => online.has(id)) },
    { title: "Offline", members: members.filter(({ id }) => !online.has(id)) },
  ]
  return groups.filter(({ members }) => members.length > 0)
}

// MARK: ChannelView

export function ChannelView({ channelUrl, setView }: ViewProps) {
  const [channel] = useDocument<ZernoChannel>(channelUrl, { suspense: true })
  const members = useSortedMembers(
    useGroupMembers(channel.group),
    channel.owner
  )
  const groups = useOnlineGroups(members)
  const typers = useTypers(useDocHandle<ZernoChannel>(channelUrl))
  const canWrite = useCanWrite(channelUrl)
  const isAdmin = useIsAdmin(channelUrl)
  const canManage = useCanManage(channelUrl)
  const [copied, showCopied] = useCopied()
  const [isClosing, setIsClosing] = useState(false)

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(channelLink({ channelUrl }))
    } catch (e) {
      toast.error("Could not copy the link", {
        description: (e as Error).message,
      })
      return
    }
    showCopied()
  }

  return (
    <>
      <PaneBody>
        <section
          className="-mx-2 flex min-w-0 flex-col gap-1"
          aria-label="Members"
        >
          {canWrite && (
            <button
              type="button"
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
              onClick={() => setView({ name: "add" })}
            >
              <span className="flex size-8 items-center justify-center rounded-full border border-dashed text-muted-foreground">
                <PlusIcon className="size-4" />
              </span>
              Add people
            </button>
          )}
          {groups.map(({ title, members }) => (
            <div key={title} role="group" aria-label={title} className="mt-2">
              <h3 className="px-2 text-xs text-muted-foreground">
                {title}, {members.length}
              </h3>
              {members.map((member) => (
                <MemberRow
                  key={member.id}
                  member={member}
                  owner={channel.owner}
                  isTyping={typers.includes(member.id)}
                  onClick={
                    canManage(member.id)
                      ? () => setView({ name: "member", id: member.id })
                      : undefined
                  }
                />
              ))}
            </div>
          ))}
        </section>
      </PaneBody>
      <div className="shrink-0 border-t px-4">
        <List>
          {canWrite && isAdmin && (
            <ListButton
              icon={<PencilIcon />}
              onClick={() => setView({ name: "edit" })}
            >
              <ItemTitle className="font-normal">Name and icon</ItemTitle>
            </ListButton>
          )}
          <ListButton
            icon={copied ? <CheckIcon /> : <LinkIcon />}
            onClick={copyLink}
            chevron={false}
          >
            <ItemTitle className="font-normal">
              {copied ? "Copied" : "Copy link"}
            </ItemTitle>
          </ListButton>
          <ListButton
            icon={<XIcon />}
            onClick={() => setIsClosing(true)}
            chevron={false}
          >
            <ItemTitle className="font-normal">Close channel</ItemTitle>
          </ListButton>
        </List>
      </div>
      <CloseChannelDialog
        channelUrl={channelUrl}
        name={channel.name}
        open={isClosing}
        setOpen={setIsClosing}
      />
    </>
  )
}
