import { GlobeIcon } from "lucide-react"
import type { AutomergeUrl } from "zerno-core"
import { useDocument, useGroupMembers } from "zerno-react"

import { useAppContext } from "@/app-context"
import { EmojiText } from "@/components/emoji"
import { useNames, useProfiles } from "@/hooks/accounts"
import type { ZernoChannel } from "@/service"
import { formatTimeThere } from "@/utilities"

const SHOWN_NAMES = 3

export interface OtherZonesProps {
  channelUrl: AutomergeUrl
  at: number /* ms */
}

/** When it is for the members of the channel who let others know their zone */
export function OtherZones({ channelUrl, at }: OtherZonesProps) {
  const { account } = useAppContext()
  const [channel] = useDocument<ZernoChannel>(channelUrl, { suspense: false })
  const members = useGroupMembers(channel?.group)
  const profiles = useProfiles()
  const nameOf = useNames()

  const names = new Map<string /* Their time */, string[]>()
  for (const { id } of members) {
    const zone = profiles.get(id)?.zone
    if (id === account || !zone) continue
    const time = formatTimeThere(at, zone)
    if (time) names.set(time, [...(names.get(time) ?? []), nameOf(id)])
  }

  return [...names].map(([time, names]) => (
    <p
      key={time}
      className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground"
    >
      <GlobeIcon className="mt-px size-3.5 shrink-0" />
      <span className="min-w-0 wrap-break-word tabular-nums">
        {time} for{" "}
        {names.length > SHOWN_NAMES ? (
          `${names.length} people`
        ) : (
          <EmojiText text={names.join(", ")} />
        )}
      </span>
    </p>
  ))
}
