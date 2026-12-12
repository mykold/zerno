import type { AutomergeUrl } from "@automerge/automerge-repo";
import { parseAutomergeUrl } from "@automerge/automerge-repo";
import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";
import {
  ContactCard,
  DocumentId,
  Identifier,
  MemberedId,
  Power,
} from "@keyhive/keyhive/slim";
import type { Account } from "./accounts.js";
import { fromHex, toHex } from "./bytes.js";

export interface DocMember {
  id: Identifier;
  power: Power;
}

export function sanitazeIdentifier(
  identifier: Identifier | string,
): Identifier {
  if (typeof identifier !== "string") return identifier;
  return new Identifier(fromHex(identifier));
}

export function documentId(id: AutomergeUrl): DocumentId {
  return new DocumentId(parseAutomergeUrl(id).binaryDocumentId);
}

function cacheKey(id: AutomergeUrl, member: Identifier): string {
  return `${id}:${toHex(member.toBytes())}`;
}

export class PowerService {
  private readonly powerCache = new Map<string, Power | undefined>();
  private readonly membersCache = new Map<AutomergeUrl, DocMember[]>();

  constructor(private readonly local: LocalKeyhive) {
    local.onChange(() => {
      this.powerCache.clear();
      this.membersCache.clear();
    });
  }

  /** Grants a contact card or an account power over a document */
  async grant(args: {
    id: AutomergeUrl;
    member: ContactCard | Account;
    power: Power;
  }): Promise<void> {
    if (args.member instanceof ContactCard) {
      await this.local.receiveContactCard(args.member);
    }
    await this.local.addMember(
      args.member.id,
      MemberedId.document(documentId(args.id)),
      args.power,
    );
  }

  /** Revokes a member power from a document */
  async revoke(args: {
    id: AutomergeUrl;
    member: Identifier | string;
  }): Promise<void> {
    await this.local.revokeMember(
      sanitazeIdentifier(args.member),
      true,
      MemberedId.document(documentId(args.id)),
    );
  }

  /** Returns the members of a given document that have at least the given power */
  async membersWithPower(args: {
    id: AutomergeUrl;
    power: Power;
  }): Promise<DocMember[]> {
    const members = await this.members(args.id);
    return members.filter((member) => member.power.atLeast(args.power));
  }

  /** Returns the individuals with power over a document, directly or through groups */
  async members(id: AutomergeUrl): Promise<DocMember[]> {
    const cached = this.membersCache.get(id);
    if (cached) return cached;

    const members: DocMember[] = [];
    for (const membership of await this.local.docMemberCapabilities(
      documentId(id),
    )) {
      members.push({ id: membership.who.id, power: membership.can });
    }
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

    const power = await this.local.accessForDoc(member, documentId(args.id));
    this.powerCache.set(key, power);
    return power;
  }

  /** Returns true if the member has at least the given power */
  async hasAtLeast(args: {
    id: AutomergeUrl;
    member: Identifier | string;
    power: Power;
  }): Promise<boolean> {
    const power = await this.getPower(args);
    return power?.atLeast(args.power) ?? false;
  }
}
