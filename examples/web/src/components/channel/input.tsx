import type { AutomergeUrl } from "@automerge/automerge-repo/slim"
import { Power, useDocHandle } from "zerno-react"

import { Composer } from "@/components/channel/composer"
import {
  NoAccessNotice,
  ReadOnlyNotice,
  UpgradeNotice,
} from "@/components/channel/input-notices"
import { useCanWrite, useChannelPower } from "@/hooks/channels"
import type { ZernoChannel } from "@/service"

export interface ChannelInputProps {
  channelUrl: AutomergeUrl
}

/** Where you write, or why you cannot */
export function ChannelInput({ channelUrl }: ChannelInputProps) {
  const channel = useDocHandle<ZernoChannel>(channelUrl, { suspense: true })
  const power = useChannelPower(channelUrl)
  const canWrite = useCanWrite(channelUrl)

  if (power === undefined) return null
  if (power === null) return <NoAccessNotice channel={channel} />
  if (canWrite) return <Composer channel={channel} />
  // Their power is enough, so it is the channel that is old
  if (power.atLeast(Power.edit())) return <UpgradeNotice channel={channel} />
  return <ReadOnlyNotice />
}
