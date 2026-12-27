import type { AutomergeUrl } from "zerno-core"
import type { DocHandle } from "zerno-react"

import type { EventDraft } from "@/components/events/event-dialog"
import { savePhoto } from "@/lib/save-files"
import { newEvent, type Service, type ZernoChannel } from "@/service"

/** Its message in the chat is sent by who calls this */
export async function createEvent(
  service: Service,
  channel: DocHandle<ZernoChannel>,
  author: string /* Account id */,
  draft: EventDraft
): Promise<AutomergeUrl> {
  const details = await savePhoto(service, channel, author, draft)
  return await service.notes.create({
    channel,
    author,
    note: newEvent(details),
    when: details.when,
  })
}
