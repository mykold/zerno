import { useDocument } from "zerno-react"

import { fileChunks, type ZernoFile, type ZernoFileList } from "@/service"

/** The chunks of `file`, `undefined` until all of them are on this device */
export function useFileChunks(file: ZernoFile): Uint8Array[] | undefined {
  const [list] = useDocument<ZernoFileList>(file.list, { suspense: false })
  if (!list) return undefined
  return fileChunks(list, file)
}
