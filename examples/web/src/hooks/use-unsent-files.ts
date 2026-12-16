import { useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo/slim"
import { toast } from "sonner"

import {
  MAX_FILE_SIZE,
  MAX_FILES_PER_MESSAGE,
  type ZernoUnsentFile,
} from "@/service"
import { prepareFile } from "@/lib/prepare-file"
import { formatSize } from "@/utilities"

// Survives a visit to another channel, on this device only
const unsent = new Map<AutomergeUrl /* channel */, ZernoUnsentFile[]>()

export function useUnsentFiles(channelUrl: AutomergeUrl) {
  const [files, setFiles] = useState(() => unsent.get(channelUrl) ?? [])
  const [preparingCount, setPreparingCount] = useState(0)

  const update = (change: (files: ZernoUnsentFile[]) => ZernoUnsentFile[]) => {
    const next = change(unsent.get(channelUrl) ?? [])
    unsent.set(channelUrl, next)
    setFiles(next)
  }

  const add = async (picked: File[]) => {
    const room = MAX_FILES_PER_MESSAGE - files.length - preparingCount
    if (picked.length > room) {
      toast.error(`A message holds up to ${MAX_FILES_PER_MESSAGE} files`)
    }
    const accepted = picked.slice(0, Math.max(room, 0))
    setPreparingCount((count) => count + accepted.length)
    for (const original of accepted) {
      try {
        const file = await prepareFile(original)
        if (file.bytes.length > MAX_FILE_SIZE) {
          toast.error(
            `${original.name} is larger than ${formatSize(MAX_FILE_SIZE)}`
          )
        } else {
          update((files) => [...files, file])
        }
      } catch (e) {
        toast.error(`Could not add ${original.name}`, {
          description: (e as Error).message,
        })
      }
      setPreparingCount((count) => count - 1)
    }
  }

  return {
    files,
    preparingCount,
    add,
    remove: (id: string) =>
      update((files) => files.filter((file) => file.id !== id)),
    clear: () => update(() => []),
    restore: (notSent: ZernoUnsentFile[]) =>
      update((files) => [...notSent, ...files]),
  }
}
