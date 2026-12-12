import { mkdir, readFile, writeFile } from "node:fs/promises";

import "@automerge/subduction";
import { Repo } from "@automerge/automerge-repo";
import {
  initKeyhiveWasm,
  KeyhiveBackend,
} from "@automerge/automerge-repo-keyhive";
import { WebSocketNetworkAdapter } from "@automerge/automerge-repo-subduction-network-websocket";
import { fromBase64, Zerno } from "zerno-core";
import type { AutomergeUrl } from "zerno-core";
import { NodeFSStorageAdapter } from "zerno-core/node";

import {
  Service,
  WorkspaceService,
  ChannelService,
  PhonebookService,
} from "./service/index.js";
import { render } from "./app.js";
import { CONFIG } from "./config.js";

initKeyhiveWasm();
const backend = await KeyhiveBackend.load({
  storage: new NodeFSStorageAdapter(CONFIG.ZERNO.STORAGE),
  network: [new WebSocketNetworkAdapter(CONFIG.RELAY.URL)],
  relays: [fromBase64(CONFIG.RELAY.KEY)],
});
const repo = new Repo({ backend });

const cacheAutomergeUrl = async (file: string, id: AutomergeUrl) => {
  await mkdir(CONFIG.ZERNO.DIR, { recursive: true });
  await writeFile(file, id, "utf-8");
};
const restoreAutomergeUrl = async (file: string): Promise<AutomergeUrl> => {
  const id = await readFile(file, "utf-8");
  return id as AutomergeUrl;
};

const zerno = new Zerno({ repo, backend });

const phonebooks = new PhonebookService(zerno);
const workspaces = new WorkspaceService(zerno, phonebooks);
const channels = new ChannelService(zerno, phonebooks);

// NOTE: For now, we accept that the user can lose the `.zerno/workspace-url` if the file
// containing it is deleted. In the future, we should create a document index.
let workspaceId: AutomergeUrl;
try {
  workspaceId = await restoreAutomergeUrl(CONFIG.ZERNO.WORKSPACE_URL);
} catch {
  const workspace = await workspaces.create();
  workspaceId = workspace.url;
  await cacheAutomergeUrl(CONFIG.ZERNO.WORKSPACE_URL, workspaceId);
}

const service = new Service(zerno, workspaces, channels, phonebooks);

(async () => {
  const { waitUntilExit } = render({
    service,
    workspaceId,
  });
  await waitUntilExit();

  await new Promise((resolve) => setTimeout(resolve, 3000));
  await repo.flush();
  await repo.shutdown();

  process.exit(0);
})();
