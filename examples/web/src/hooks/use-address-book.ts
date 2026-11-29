import { useMemo } from "react"
import { NUDGE_FIELD } from "@automerge/automerge-repo-keyhive"
import { useDocSelector, useDocuments } from "zerno-react"

import { useAppContext } from "@/app-context"
import type { ZernoChannel, ZernoPhonebook } from "@/service"

/** Contact cards of everyone in your channels, by identifier */
export function useAddressBook(): Map<string, string /* ContactCard JSON */> {
  const { workspace } = useAppContext()
  const channelUrls = useDocSelector(workspace, (d) => d.channels)
  const [channels] = useDocuments<ZernoChannel>(channelUrls, {
    suspense: false,
  })

  const phonebookUrls = useMemo(
    () => [...channels.values()].map((channel) => channel.phonebookId),
    [channels]
  )
  const [phonebooks] = useDocuments<ZernoPhonebook>(phonebookUrls, {
    suspense: false,
  })

  // Keyhive writes NUDGE_FIELD into every document it grants access to
  return useMemo(
    () =>
      new Map(
        [...phonebooks.values()].flatMap((phonebook) =>
          Object.entries(phonebook).filter(([key]) => key !== NUDGE_FIELD)
        )
      ),
    [phonebooks]
  )
}
