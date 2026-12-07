import type { AutomergeUrl } from "@automerge/automerge-repo";
import {
  Access as Power,
  ContactCard,
  Identifier,
  docIdFromAutomergeUrl,
} from "@automerge/automerge-repo-keyhive";
import type {
  AutomergeRepoKeyhive,
  DocMember,
} from "@automerge/automerge-repo-keyhive";
import type { Account } from "./accounts.js";
import {
  hexToUint8Array,
  uint8ArrayToHex,
} from "@automerge/automerge-repo-keyhive/dist/utilities.js";

export function sanitazeIdentifier(
  identifier: Identifier | string,
): Identifier {
  if (typeof identifier !== "string") return identifier;
  return new Identifier(hexToUint8Array(identifier));
}

function cacheKey(id: AutomergeUrl, member: Identifier): string {
  return `${id}:${uint8ArrayToHex(member.toBytes())}`;
}

export class PowerService {
  private readonly powerCache = new Map<string, Power | undefined>();
  private readonly membersCache = new Map<AutomergeUrl, DocMember[]>();

  constructor(private readonly hive: AutomergeRepoKeyhive) {
    const clear = () => {
      this.powerCache.clear();
      this.membersCache.clear();
    };
    hive.emitter.on("update", clear);
    hive.networkAdapter.on("ingest-remote", clear);
  }

  /** Grants a contact card or an account power over a document */
  async grant(args: {
    id: AutomergeUrl;
    member: ContactCard | Account;
    power: Power;
  }): Promise<void> {
    if (args.member instanceof ContactCard) {
      await this.hive.addMemberToDoc(args.id, args.member, args.power);
    } else {
      const doc = await this.hive.keyhive.getDocument(
        docIdFromAutomergeUrl(args.id),
      );
      if (!doc) throw new Error("Document not found");
      await this.hive.keyhive.addMember(
        args.member.toAgent(),
        doc.toMembered(),
        args.power,
        [],
      );
    }
    this.powerCache.delete(cacheKey(args.id, args.member.id));
    this.membersCache.delete(args.id);
  }

  /** Revokes a member power from a document */
  async revoke(args: {
    id: AutomergeUrl;
    member: Identifier | string;
  }): Promise<void> {
    const member = sanitazeIdentifier(args.member);
    await this.hive.revokeMemberFromDoc(args.id, member);
    this.powerCache.delete(cacheKey(args.id, member));
    this.membersCache.delete(args.id);
  }

  /** Returns the members of a given document that have at least the given power */
  async membersWithPower(args: {
    id: AutomergeUrl;
    power: Power;
  }): Promise<DocMember[]> {
    const members: DocMember[] = [];
    for (const member of await this.members(args.id)) {
      // 'access' must be defined, since we call '.addSyncServerRelayToDoc'
      if (member.access?.atLeast(args.power)) members.push(member);
    }
    return members;
  }

  /** Returns the members of a given document */
  async members(id: AutomergeUrl): Promise<DocMember[]> {
    const cached = this.membersCache.get(id);
    if (cached) return cached;

    const members = await this.hive.listMembers(id);
    this.membersCache.set(id, members);
    return members;
  }

  /** Returns the power of a given member */
  async getPower(args: {
    id: AutomergeUrl;
    member: Identifier | string;
  }): Promise<Power | undefined> {
    const member = sanitazeIdentifier(args.member);

    const key = cacheKey(args.id, member);
    if (this.powerCache.has(key)) return this.powerCache.get(key);

    const power = await this.hive.accessForDoc(member, args.id);
    this.powerCache.set(key, power);
    return power;
  }

  /** Returns true if `member` holds power over a document through a delegation signed by `issuer` */
  async isGrantedBy(args: {
    id: AutomergeUrl;
    member: Identifier | string;
    issuer: Identifier | string;
  }): Promise<boolean> {
    const member = uint8ArrayToHex(sanitazeIdentifier(args.member).toBytes());
    const issuer = uint8ArrayToHex(sanitazeIdentifier(args.issuer).toBytes());
    const doc = await this.hive.keyhive.getDocument(
      docIdFromAutomergeUrl(args.id),
    );
    if (!doc) return false;

    return (await doc.members()).some(
      (capability) =>
        uint8ArrayToHex(capability.who.id.toBytes()) === member &&
        uint8ArrayToHex(capability.proof.verifyingKey) === issuer,
    );
  }

  /** Returns true if the current user has at least the given power */
  async hasAtLeast(args: {
    id: AutomergeUrl;
    member: Identifier | string;
    power: Power;
  }): Promise<boolean> {
    const member = sanitazeIdentifier(args.member);
    const power = await this.getPower({ id: args.id, member: member });
    return power?.atLeast(args.power) ?? false;
  }
}
