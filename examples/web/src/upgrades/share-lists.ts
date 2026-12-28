import { Power } from "zerno-core"
import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"

import type {
  ContentService,
  ZernoChannel,
  ZernoMessageList,
  ZernoWorkspace,
} from "../service"

const SHARED_KEY = "zerno-web.lists-shared"

/**
 * Before 2026-12-29 only the device that wrote a message could change it, and
 * what your other devices deleted stayed for everyone else. Only that device
 * can give them the power, so each does it for its own messages and files
 */
export async function shareLists(args: {
  zerno: Zerno
  contents: ContentService
  workspace: DocHandle<ZernoWorkspace>
}): Promise<void> {
  if (localStorage.getItem(SHARED_KEY)) return
  const { zerno, contents, workspace } = args
  const { account, channelUrls } = workspace.fullDoc()
  const device = zerno.identity.id

  const share = async (id: AutomergeUrl) => {
    const own = { id, member: account, power: Power.edit() }
    if (await zerno.power.hasAtLeast(own)) return
    if ((await zerno.power.maker(id)) === device) await zerno.power.grant(own)
  }

  for (const channelUrl of channelUrls) {
    const channel = await zerno.documents.lookUp<ZernoChannel>(channelUrl)
    if (!channel) continue
    const { messages, files } = await contents.read(channel)
    if (files[device]) await share(files[device])

    let listUrl: AutomergeUrl | undefined = messages[device]
    while (listUrl) {
      const page: DocHandle<ZernoMessageList> | undefined =
        await zerno.documents.lookUp<ZernoMessageList>(listUrl)
      if (!page) break
      const list = page.fullDoc()
      const fileLists = new Set<AutomergeUrl>()
      for (const message of list.messages) {
        for (const file of message.files ?? []) {
          // The bytes of a sticker are never deleted
          if (!file.sticker) fileLists.add(file.list)
        }
      }
      for (const fileList of fileLists) await share(fileList)
      await share(listUrl)
      listUrl = list.previous
    }
  }
  localStorage.setItem(SHARED_KEY, "1")
}
