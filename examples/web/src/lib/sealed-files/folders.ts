/** In the private files of the browser, all in it is encrypted */
export const FOLDER = "large-files"
/** What is on its way into or out of it, only until the next start */
export const TEMPORARY = "temporary-files"

export const canKeepLargeFiles =
  typeof navigator !== "undefined" &&
  !!navigator.storage &&
  "getDirectory" in navigator.storage

async function removeFolder(name: string) {
  const root = await navigator.storage.getDirectory()
  await root.removeEntry(name, { recursive: true }).catch((e: Error) => {
    if (e.name !== "NotFoundError") throw e
  })
}

export async function deleteTemporaryFiles() {
  if (canKeepLargeFiles) await removeFolder(TEMPORARY)
}

export async function deleteLargeFiles() {
  if (!canKeepLargeFiles) return
  await removeFolder(FOLDER)
  await removeFolder(TEMPORARY)
}

/** How much each file of the folder takes, by name */
export async function folderSizes(name: string): Promise<Map<string, number>> {
  const sizes = new Map<string, number>()
  if (!canKeepLargeFiles) return sizes
  const root = await navigator.storage.getDirectory()
  const folder = await root.getDirectoryHandle(name, { create: true })
  // Not in the types of TypeScript for a page
  const { values } = folder as unknown as {
    values: () => AsyncIterable<FileSystemFileHandle>
  }
  for await (const handle of values.call(folder)) {
    sizes.set(handle.name, (await handle.getFile()).size)
  }
  return sizes
}

/** Deletes what is not among `names`: what was never sent stays without a message */
export async function deleteOtherFiles(names: Set<string>) {
  if (!canKeepLargeFiles) return
  const root = await navigator.storage.getDirectory()
  const folder = await root.getDirectoryHandle(FOLDER, { create: true })
  // Not in the types of TypeScript for a page
  const { keys } = folder as unknown as { keys: () => AsyncIterable<string> }
  for await (const name of keys.call(folder)) {
    if (!names.has(name)) await folder.removeEntry(name)
  }
}
