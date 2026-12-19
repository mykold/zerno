import {
  KeyhiveBackend,
  type KeyhiveBackendOptions,
} from "@automerge/automerge-repo-keyhive";
import type { StorageAdapter } from "@automerge/automerge-repo-subduction";

const ARCHIVE_KEY = "keyhive/archive";
const OLD_HEADER = "KHIV";
const HEADER = "KHA";

/** A keyhive backend that also opens what earlier versions of Zerno stored */
export async function loadBackend(
  options: KeyhiveBackendOptions,
): Promise<KeyhiveBackend> {
  if (options.storage) await upgradeArchive(options.storage);
  const backend = await KeyhiveBackend.load(options);
  // With a signer a document is refused if any change in it has no signature,
  // and no document made on automerge-repo 3.0.0-rc.1 has them
  backend.signer = () => undefined;
  return backend;
}

/**
 * Keyhive 0.11 starts its archive with other letters than 0.10 and refuses the
 * old ones; the rest is the same.
 */
async function upgradeArchive(storage: StorageAdapter): Promise<void> {
  const [archive] = await storage.loadMany([ARCHIVE_KEY]);
  if (!archive) return;
  const header = new TextDecoder().decode(archive.slice(0, OLD_HEADER.length));
  if (header !== OLD_HEADER) return;

  const rest = archive.slice(OLD_HEADER.length);
  const upgraded = new Uint8Array(HEADER.length + rest.length);
  upgraded.set(new TextEncoder().encode(HEADER));
  upgraded.set(rest, HEADER.length);
  await storage.compareAndSwap(ARCHIVE_KEY, archive, upgraded);
}
