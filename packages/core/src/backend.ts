import {
  KeyhiveBackend,
  type KeyhiveBackendOptions,
} from "@automerge/automerge-repo-keyhive";
import { upgradeArchive } from "./upgrade-rc1.js"; // TODO(rc1)

/** A keyhive backend that also opens what earlier versions of Zerno stored */
export async function loadBackend(
  options: KeyhiveBackendOptions,
): Promise<KeyhiveBackend> {
  if (options.storage) await upgradeArchive(options.storage); // TODO(rc1)
  const backend = await KeyhiveBackend.load(options);
  // TODO(unsigned): a document with a signer is refused if any change in it has
  // no signature, and none of ours has them. New builds are not enough to drop
  // this, every document has to be signed or made again first
  backend.signer = () => undefined;
  return backend;
}
