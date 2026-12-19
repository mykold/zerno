import { useEffect, useState } from "react"
import { CheckIcon, CopyIcon, PencilIcon, PlusIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import { Power, useDocument, useGroupMembers, usePower } from "zerno-react"

import { ItemTitle } from "@/components/ui/item"
import { MemberRow, useSortedMembers } from "@/components/member-row"
import { CloseChannelDialog } from "@/components/channel/close-channel-dialog"
import type { ZernoChannel } from "@/service"

import type { ViewProps } from "./index"
import { List, ListButton, PaneBody } from "./layout"
import { useCanManage } from "./member"

// MARK: ChannelView

export function ChannelView({ url, setView }: ViewProps) {
  const [channel] = useDocument<ZernoChannel>(url, { suspense: true })
  const members = useSortedMembers(
    useGroupMembers(channel.group),
    channel.owner
  )
  const canEdit = usePower(url)?.atLeast(Power.edit()) ?? false
  const canManage = useCanManage(url)
  const [copied, setCopied] = useState(false)
  const [isClosing, setIsClosing] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(url)
    } catch (e) {
      toast.error("Could not copy the URL", {
        description: (e as Error).message,
      })
      return
    }
    setCopied(true)
  }

  return (
    <>
      <PaneBody>
        <section
          className="-mx-2 flex min-w-0 flex-col gap-1"
          aria-label="Members"
        >
          <h3 className="px-2 text-xs text-muted-foreground">
            {members.length} {members.length === 1 ? "member" : "members"}
          </h3>
          {canEdit && (
            <button
              type="button"
              className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
              onClick={() => setView({ name: "add" })}
            >
              <span className="flex size-6 items-center justify-center rounded-full border border-dashed text-muted-foreground">
                <PlusIcon className="size-3.5" />
              </span>
              Add people
            </button>
          )}
          {members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              owner={channel.owner}
              onClick={
                canManage(member)
                  ? () => setView({ name: "member", id: member.id })
                  : undefined
              }
            />
          ))}
        </section>
      </PaneBody>
      <div className="shrink-0 border-t px-4">
        <List>
          {canEdit && (
            <ListButton
              icon={<PencilIcon />}
              onClick={() => setView({ name: "rename" })}
            >
              <ItemTitle className="font-normal">Rename</ItemTitle>
            </ListButton>
          )}
          <ListButton
            icon={copied ? <CheckIcon /> : <CopyIcon />}
            onClick={copyUrl}
            chevron={false}
          >
            <ItemTitle className="font-normal">
              {copied ? "Copied" : "Copy URL"}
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
        url={url}
        name={channel.name}
        open={isClosing}
        setOpen={setIsClosing}
      />
    </>
  )
}
