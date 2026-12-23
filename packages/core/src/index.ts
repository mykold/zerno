import type { DocHandle as RepoDocHandle } from "@automerge/automerge-repo";
import type { KeyhiveExtensions } from "@automerge/automerge-repo-keyhive";

export { Zerno } from "./zerno.js";
export type { ZernoOptions } from "./zerno.js";

export { loadBackend } from "./backend.js";
export { DocumentService } from "./document.js";
export { VersionedDocuments } from "./versions.js";
export { PowerService } from "./power.js";
export { GroupService } from "./groups.js";
export { AccountService, accountId } from "./accounts.js";
export {
  InviteRevokedError,
  InviteService,
  InviteUsedError,
} from "./invites.js";
export { SignalService, isSignalAddress } from "./signals.js";
export { SignalPeers } from "./signal-peers.js";
export {
  IdentityService,
  encodeContactCard,
  decodeContactCard,
} from "./identity.js";
export { toHex, fromHex, toBase64, fromBase64 } from "./bytes.js";

export type {
  DocumentStatus,
  Migration,
  Versioned,
  VersionedOptions,
} from "./versions.js";
export type { GroupDocument, GroupMember } from "./groups.js";
export type { DocMember } from "./power.js";
export type { Account, Creator } from "./accounts.js";
export type { Invite } from "./invites.js";
export type { Signal, SignalChannel } from "./signals.js";

/** A document handle of a Repo on the keyhive backend */
export type DocHandle<T> = RepoDocHandle<T, KeyhiveExtensions>;

export type { AutomergeUrl, Repo } from "@automerge/automerge-repo";
export type { KeyhiveExtensions } from "@automerge/automerge-repo-keyhive";
export type { NetworkAdapter } from "@automerge/automerge-repo-subduction";
export {
  ContactCard,
  GroupId,
  Identifier,
  Power,
} from "@keyhive/keyhive/slim";
