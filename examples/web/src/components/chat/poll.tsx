import { useState } from "react"
import { CheckIcon } from "lucide-react"
import { cn } from "cn"

import { AccountAvatar } from "@/components/account-avatar"
import { AccountName } from "@/components/account-name"
import { EmojiText } from "@/components/emoji"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { Votes } from "@/hooks/polls"
import { chosenOptions, type ZernoPoll } from "@/service"

const NO_VOTES: Votes = new Map()

export interface PollProps {
  question: string
  poll: ZernoPoll
  votes: Votes | undefined
  myId: string
  canWrite: boolean
  onVote: (option: number) => void
}

export function Poll({
  question,
  poll,
  votes = NO_VOTES,
  myId,
  canWrite,
  onVote,
}: PollProps) {
  const [isShowingVotes, setIsShowingVotes] = useState(false)

  const voters: string[][] = poll.options.map(() => [])
  let total = 0
  for (const [account, vote] of votes) {
    const chosen = chosenOptions(poll, vote)
    if (chosen.length > 0) total++
    for (const option of chosen) voters[option]?.push(account)
  }

  return (
    <div role="group" aria-label="Poll" className="w-72 max-w-full pb-0.5">
      {poll.options.map((text, option) => {
        const count = voters[option].length
        const isMine = voters[option].includes(myId)
        return (
          <button
            key={option}
            type="button"
            aria-pressed={isMine}
            aria-label={`${text}, ${count === 1 ? "1 vote" : `${count} votes`}`}
            disabled={!canWrite}
            onClick={() => onVote(option)}
            className="-mx-1.5 grid w-[calc(100%+0.75rem)] grid-cols-[auto_1fr_auto] items-center gap-x-2 rounded-md px-1.5 py-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 enabled:hover:bg-foreground/5"
          >
            <span
              className={cn(
                "grid size-4 place-items-center border border-muted-foreground/60",
                poll.multiple ? "rounded-sm" : "rounded-full",
                isMine && "border-transparent bg-foreground text-background"
              )}
            >
              {isMine && <CheckIcon className="size-3" strokeWidth={3} />}
            </span>
            <span className="min-w-0 wrap-break-word">
              <EmojiText text={text} />
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {count}
            </span>
            <span className="col-start-2 col-end-4 mt-1 h-1 overflow-hidden rounded-full bg-foreground/15">
              <span
                className="block h-full rounded-full bg-foreground/70"
                style={{ width: `${(100 * count) / Math.max(total, 1)}%` }}
              />
            </span>
          </button>
        )
      })}
      <div className="flex h-6 items-center justify-between text-xs text-muted-foreground">
        <span>{poll.multiple ? "Multiple answers" : "One answer"}</span>
        {total === 0 ? (
          <span>No votes yet</span>
        ) : (
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-xs text-muted-foreground tabular-nums"
            onClick={() => setIsShowingVotes(true)}
          >
            {total === 1 ? "1 person voted" : `${total} people voted`}
          </Button>
        )}
      </div>
      <Dialog open={isShowingVotes} onOpenChange={setIsShowingVotes}>
        <DialogContent className="max-h-[80dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Votes</DialogTitle>
            <DialogDescription className="wrap-anywhere">
              <EmojiText text={question} />
            </DialogDescription>
          </DialogHeader>
          {poll.options.map((text, option) => (
            <section key={option} className="min-w-0 space-y-2">
              <h3 className="flex gap-2 text-sm font-medium">
                <span className="min-w-0 flex-1 wrap-break-word">
                  <EmojiText text={text} />
                </span>
                <span className="font-normal text-muted-foreground tabular-nums">
                  {voters[option].length}
                </span>
              </h3>
              <ul className="space-y-1.5">
                {voters[option].map((account) => (
                  <li key={account} className="flex items-center gap-2 text-sm">
                    <AccountAvatar id={account} className="size-6" />
                    <span className="min-w-0 truncate">
                      <AccountName id={account} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </DialogContent>
      </Dialog>
    </div>
  )
}
