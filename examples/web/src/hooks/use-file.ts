import { useEffect, useSyncExternalStore } from "react"
import { useDocument } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useLoadLimit } from "@/hooks/use-load-limit"
import { fileChunks, type ZernoFile, type ZernoFileList } from "@/service"

export type FileState =
  | { status: "waiting" } // Larger than the limit and not on this device
  | { status: "loading" }
  | { status: "loaded"; chunks: Uint8Array[] }

/**
 * Loads `file` if it is within the limit or on this device already, so what
 * was seen once stays there offline. The rest waits for `request`.
 */
export function useFile(file: ZernoFile): [FileState, request: () => void] {
  const { files } = useAppContext().service.channels
  const limit = useLoadLimit()
  const isRequested = useSyncExternalStore(
    (onChange) => files.onRequest(onChange),
    () => files.isRequested(file)
  )
  const request = () => files.request(file)

  useEffect(() => {
    if (files.isRequested(file)) return
    if (file.size <= limit) {
      files.request(file)
      return
    }
    files.isOnDevice(file).then((isOnDevice) => {
      if (isOnDevice) files.request(file)
    })
  }, [files, file, limit])

  const [list] = useDocument<ZernoFileList>(
    isRequested ? file.list : undefined,
    { suspense: false }
  )
  if (!isRequested) return [{ status: "waiting" }, request]
  const chunks = list && fileChunks(list, file)
  if (!chunks) return [{ status: "loading" }, request]
  return [{ status: "loaded", chunks }, request]
}
