import {
  KeyhiveBackend,
  type KeyhiveBackendOptions,
} from "@automerge/automerge-repo-keyhive";
import { Writers } from "./writers.js";
import { ignoreEvents, repairAccounts } from "./self-removals.js"; // TODO(self-removals)
import { upgradeArchive } from "./upgrade-rc1.js"; // TODO(rc1)

/** A keyhive backend that also opens what earlier versions of Zerno stored */
export async function loadBackend(
  options: KeyhiveBackendOptions,
): Promise<KeyhiveBackend> {
  const { storage, network = [], ...rest } = options;
  if (storage) await upgradeArchive(storage); // TODO(rc1)
  // Without the network until what is stored has been looked at
  let backend = await load({ ...rest, storage });
  // TODO(self-removals): both lines, and the network goes back to the options
  if (storage) {
    const isRepaired = await repairAccounts(backend.keyhive(), storage);
    if (isRepaired) backend = await load({ ...rest, storage });
    await ignoreEvents(backend.keyhive(), storage);
  }
  for (const adapter of network) backend.addNetworkAdapter(adapter);
  return backend;
}

async function load(options: KeyhiveBackendOptions): Promise<KeyhiveBackend> {
  // TODO(writers): until the backend itself refuses what a reader writes. It is
  // `writers.ts` and the patch that lets a policy through
  let writers: Writers | undefined;
  const backend = await KeyhiveBackend.load({
    ...options,
    policy: (inner) => (writers = new Writers(inner)),
  });
  writers?.start(backend.keyhive());
  // TODO(unsigned): a document with a signer is refused if any change in it has
  // no signature, and none of ours has them. New builds are not enough to drop
  // this, every document has to be signed or made again first
  backend.signer = () => undefined;
  return backend;
}
