import { useAppContext } from "@/app-context"
import { EmojiText } from "@/components/emoji"
import { TimeAgo } from "@/components/time-ago"
import { useNames } from "@/hooks/accounts"

export interface HappenedProps {
  what: string
  at: number /* ms */
  by?: string /* Account id */
}

/** "Edited 5 min ago by Olena", where the answers stand out from the words */
export function Happened({ what, at, by }: HappenedProps) {
  const { account } = useAppContext()
  const nameOf = useNames()

  return (
    <>
      {what} <TimeAgo at={at} className="text-foreground" />
      {by && (
        <>
          {" by "}
          <span className="text-foreground">
            {by === account ? "you" : <EmojiText text={nameOf(by)} />}
          </span>
        </>
      )}
    </>
  )
}
