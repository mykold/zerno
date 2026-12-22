import {
  KeyhiveBackend,
  type KeyhiveBackendOptions,
} from "@automerge/automerge-repo-keyhive";
import { Writers } from "./writers.js";
import { upgradeArchive } from "./upgrade-rc1.js"; // TODO(rc1)

/** A keyhive backend that also opens what earlier versions of Zerno stored */
export async function loadBackend(
  options: KeyhiveBackendOptions,
): Promise<KeyhiveBackend> {
  if (options.storage) await upgradeArchive(options.storage); // TODO(rc1)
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
