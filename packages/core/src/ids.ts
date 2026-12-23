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
