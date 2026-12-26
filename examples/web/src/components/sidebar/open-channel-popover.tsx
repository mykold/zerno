import { useState } from "react"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import { ArrowRightIcon, LinkIcon, Loader2Icon } from "lucide-react"
import { isValidAutomergeUrl } from "@automerge/automerge-repo"

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useAppContext } from "@/app-context"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  channelPath,
  parseChannelLink,
  type ChannelLink,
} from "@/lib/channel-link"

/** A link, or only the address of the channel document */
function linkIn(text: string): ChannelLink | undefined {
  if (isValidAutomergeUrl(text)) return { channelUrl: text }
  return parseChannelLink(text)
}

export interface OpenChannelPopoverProps {
  children: React.ReactNode
}

export function OpenChannelPopover({ children }: OpenChannelPopoverProps) {
  const { workspace, service } = useAppContext()
  const navigate = useNavigate()

  const [text, setText] = useState("")
  const [isOpen, setIsOpen] = useState(false)
  const [isOpening, setIsOpening] = useState(false)

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open)
    if (!open) {
      setText("")
      setIsOpening(false)
    }
  }

  const handleOpenChannel = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!text.trim() || isOpening) return

    setIsOpening(true)
    try {
      const link = linkIn(text.trim())
      if (!link) throw new Error("This is not a channel link")
      const channel = await service.channels.find(link.channelUrl)
      await service.channelList.open({ workspace, channel })

      setIsOpen(false)
      setText("")
      navigate(channelPath(link))
    } catch (e) {
      const message = (e as Error).message
      toast.error("Could not open channel", { description: message })
    } finally {
      setIsOpening(false)
    }
  }

  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="start"
        className="w-80 max-w-(--radix-popover-content-available-width) p-3 shadow-md"
      >
        <div className="space-y-3">
          <div className="space-y-1">
            <h4 className="text-sm leading-none font-medium">Open channel</h4>
            <p className="text-xs text-muted-foreground">
              Paste the link that another member gave you
            </p>
          </div>
          <form onSubmit={handleOpenChannel}>
            <div className="relative flex items-center">
              <LinkIcon className="absolute left-2.5 h-4 w-4 text-muted-foreground/70" />
              <Input
                id="url"
                aria-label="Channel link"
                placeholder={`${location.host}/channels/...`}
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="h-9 pr-9 pl-9 text-sm focus-visible:ring-1"
                autoComplete="off"
                disabled={isOpening}
              />
              <Button
                type="submit"
                size="icon"
                variant="ghost"
                disabled={!text.trim() || isOpening}
                className="absolute right-1 h-7 w-7 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              >
                {isOpening ? (
                  <Loader2Icon className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRightIcon className="h-4 w-4" />
                )}
                <span className="sr-only">Open</span>
              </Button>
            </div>
          </form>
        </div>
      </PopoverContent>
    </Popover>
  )
}
