import {
  KeyhiveBackend,
  type KeyhiveBackendOptions,
} from "@automerge/automerge-repo-keyhive";
import { Writers } from "./writers.js";
import { upgradeArchive } from "./upgrades/archive-header.js";
import { ignoreEvents, repairAccounts } from "./upgrades/self-removals.js";

/** A keyhive backend that also opens what earlier versions of Zerno stored */
export async function loadBackend(
  options: KeyhiveBackendOptions,
): Promise<KeyhiveBackend> {
  const { storage, network = [], ...rest } = options;
  if (storage) await upgradeArchive(storage);
  // Without the network until what is stored has been looked at
  let backend = await load({ ...rest, storage });
  if (storage) {
    const isRepaired = await repairAccounts(backend.keyhive(), storage);
    if (isRepaired) backend = await load({ ...rest, storage });
    await ignoreEvents(backend.keyhive(), storage);
  }
  for (const adapter of network) backend.addNetworkAdapter(adapter);
  return backend;
}

async function load(options: KeyhiveBackendOptions): Promise<KeyhiveBackend> {
  // UPSTREAM(writers): the backend takes what a reader writes. Goes away with
  // `writers.ts` and the patch that lets a policy through.
  // Until: the backend itself refuses it
  let writers: Writers | undefined;
  const backend = await KeyhiveBackend.load({
    ...options,
    policy: (inner) => (writers = new Writers(inner)),
  });
  writers?.start(backend.keyhive());
  // A document with a signer is refused if any change in it has no signature,
  // and none of ours has them. To drop this, every document has to be signed or
  // made again first
  backend.signer = () => undefined;
  return backend;
}
