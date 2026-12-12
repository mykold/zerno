import type { AutomergeUrl, DocHandle } from "@automerge/automerge-repo";
import {
  Access as Power,
  ContactCard,
  Identifier,
} from "@automerge/automerge-repo-keyhive";
import {
  hexToUint8Array,
  uint8ArrayToHex,
} from "@automerge/automerge-repo-keyhive/dist/utilities.js";
import type { PowerService } from "./power.js";
import type { DocumentService } from "./document.js";
import type { IdentityService } from "./identity.js";
import type { Account, AccountService } from "./accounts.js";
import { sanitazeIdentifier } from "./power.js";

export interface GroupMember {
  id: Identifier;
  power: Power;
}

type GroupMemberRecord =
  | {
      contactCardJson: string;
      power: string; /* Power.toString(): "relay" | "read" | "edit" | "admin" */
    }
  // TODO(bump-deps): a native group takes the account itself as a member
  | {
      account: string; /* AccountService.code() */
      power: string; /* Power.toString() */
    };

interface GroupDocumentRecord {
  id: AutomergeUrl;
  power: string; /* Power.toString() */
  /* Identifier hex of the agent that added it, the only one whose grants give a derivable key */
  author?: string;
}

export interface Group {
  members: Record<string /* Identifier hex */, GroupMemberRecord>;
  documents: GroupDocumentRecord[];
}

/**
 * Reverted from keyhive's native Group API (2663f5f, e1bd49d): its CGKA
 * membership never got the "nudge" that gives a new member a derivable
 * decryption key, so joins were unreliable (~50% pass rate in testing)
 * even after patching that gap. Too immature to build on right now —
 * revisit once keyhive's Group API matures.
 *
 * A group here is just a synced document listing members (with their
 * ContactCard, for granting them documents added later) and documents
 * (with the power granted for each). `grant`/`addDocument` below
 * replicate "one grant covers future members and documents" by directly
 * granting each member each document, capped at the lower of the two
 * powers (same rule keyhive itself uses).
 */
export class GroupService {
  constructor(
    private readonly documents: DocumentService,
    private readonly power: PowerService,
    private readonly identity: IdentityService,
    private readonly accounts: AccountService,
  ) {}

  async create(): Promise<DocHandle<Group>> {
    return await this.documents.create<Group>({
      members: {},
      documents: [],
    });
  }

  /** Resolves a group by its url */
  async find(url: AutomergeUrl): Promise<DocHandle<Group>> {
    return await this.documents.find<Group>(url);
  }

  /**
   * Adds a member, granting them power over the group and over the documents
   * this agent authored. Only an author's grant gives a derivable key, so the
   * other documents are granted by their own authors through {@link reconcile}.
   */
  async grant(args: {
    group: DocHandle<Group>;
    member: ContactCard | Account;
    power: Power;
  }): Promise<void> {
    // Also grant the group document itself, so the member can read the
    // roster and call addDocument for their own documents later.
    await this.power.grant({
      id: args.group.url,
      member: args.member,
      power: args.power,
    });

    let record: GroupMemberRecord;
    if (args.member instanceof ContactCard) {
      record = {
        contactCardJson: args.member.toJson(),
        power: args.power.toString(),
      };
    } else {
      record = {
        account: await this.accounts.code(args.member),
        power: args.power.toString(),
      };
    }

    // Written first, so the other authors see the member even if a grant below fails
    const idHex = uint8ArrayToHex(args.member.id.toBytes());
    args.group.change((d) => {
      d.members[idHex] = record;
    });

    await this.grantAuthored(args.group, record);
  }

  /**
   * TEMPORARY, native groups do this themselves: grants every member the
   * documents this agent authored that they do not have yet. Run it whenever
   * the group or keyhive changes.
   */
  async reconcile(group: DocHandle<Group>): Promise<void> {
    const me = this.identity.id("string");
    for (const [idHex, member] of Object.entries(group.doc().members)) {
      // Our own power comes from the document itself, not from a grant of ours
      if (idHex === me) continue;
      try {
        await this.grantAuthored(group, member);
      } catch (err) {
        console.warn("[groups] reconcile failed for a member:", err);
      }
    }
  }

  private async grantAuthored(
    group: DocHandle<Group>,
    record: GroupMemberRecord,
  ): Promise<void> {
    const me = this.identity.id("string");
    const member = await this.memberOf(record);
    for (const doc of group.doc().documents) {
      if (doc.author !== me) continue;

      // Not `hasAtLeast`: a member granted by someone else has the power but
      // no derivable key, so only a grant of our own counts
      const granted = await this.power.isGrantedBy({
        id: doc.id,
        member: member.id,
        issuer: me,
      });
      if (granted) continue;

      const power = await this.powerOver(record, member, doc.power);
      await this.power.grant({ id: doc.id, member, power });
    }
  }

  private async memberOf(
    record: GroupMemberRecord,
  ): Promise<ContactCard | Account> {
    if ("account" in record) return await this.accounts.receive(record.account);
    return ContactCard.fromJson(record.contactCardJson);
  }

  /**
   * The lower of the two powers, except that our own account gets at least
   * edit over our documents.
   *
   * TODO(bump-deps): return the lower of the two powers. Relay 0.17.2 judges a
   * writer by the last route it walked (`Group::transitive_members`), so a
   * read route through our own account rejects our own commits.
   */
  private async powerOver(
    record: GroupMemberRecord,
    member: ContactCard | Account,
    docPower: string,
  ): Promise<Power> {
    const memberPower = Power.fromString(record.power);
    const document = Power.fromString(docPower);
    let power = memberPower.atLeast(document) ? document : memberPower;

    if (member instanceof ContactCard) return power;
    if (power.atLeast(Power.edit())) return power;
    if (await this.accounts.isMine(member)) power = Power.edit();
    return power;
  }

  /** Removes a member from the group (does not revoke past document grants). */
  async revoke(args: {
    group: DocHandle<Group>;
    member: Identifier | string;
  }): Promise<void> {
    const idHex = uint8ArrayToHex(sanitazeIdentifier(args.member).toBytes());
    args.group.change((d) => {
      delete d.members[idHex];
    });
  }

  /** Registers a document with the group, granting every current member power over it. */
  async addDocument(args: {
    group: DocHandle<Group>;
    id: AutomergeUrl;
    power: Power;
  }): Promise<void> {
    for (const record of Object.values(args.group.doc().members)) {
      const member = await this.memberOf(record);
      await this.power.grant({
        id: args.id,
        member,
        power: await this.powerOver(record, member, args.power.toString()),
      });
    }
    args.group.change((d) => {
      if (!d.documents.some((doc) => doc.id === args.id)) {
        d.documents.push({
          id: args.id,
          power: args.power.toString(),
          author: this.identity.id("string"),
        });
      }
    });
  }

  /** Returns all members of the group. */
  async members(group: DocHandle<Group>): Promise<GroupMember[]> {
    return Object.entries(group.doc().members).map(([idHex, member]) => ({
      id: new Identifier(hexToUint8Array(idHex)),
      power: Power.fromString(member.power),
    }));
  }
}
