import type { StorageAdapter } from "@automerge/automerge-repo-subduction";

const ARCHIVE_KEY = "keyhive/archive";
const OLD_HEADER = "KHIV";
const HEADER = "KHA";

/**
 * Builds from before 2026-12-19 had keyhive 0.10. Since 0.11 it starts its
 * archive with other letters and refuses the old ones; the rest is the same.
 */
export async function upgradeArchive(storage: StorageAdapter): Promise<void> {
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
