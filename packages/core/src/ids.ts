import type { AutomergeUrl } from "@automerge/automerge-repo";
import { parseAutomergeUrl } from "@automerge/automerge-repo";
import { DocumentId, GroupId, Identifier } from "@keyhive/keyhive/slim";
import { fromHex, toHex } from "./bytes.js";

// Outside of core every id is a string: hex for devices, accounts, groups and
// invites, a url for documents. Keyhive's own objects stay in here

export function idOf(id: { toBytes(): Uint8Array }): string {
  return toHex(id.toBytes());
}

export function toIdentifier(id: string): Identifier {
  return new Identifier(fromHex(id));
}

export function toGroupId(id: string): GroupId {
  return new GroupId(fromHex(id));
}

export function toDocumentId(url: AutomergeUrl): DocumentId {
  return new DocumentId(parseAutomergeUrl(url).binaryDocumentId);
}

/**
 * Keyhive takes an address for a document id, which is a public key: only some
 * of the 32-byte values are one, and opening another breaks its sync. Check an
 * address that someone else wrote.
 */
export function isSignalAddress(value: unknown): value is string {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) return false;
  try {
    new DocumentId(fromHex(value)).free();
    return true;
  } catch {
    return false;
  }
}
