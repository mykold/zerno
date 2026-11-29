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
import { sanitazeIdentifier } from "./power.js";

export interface GroupMember {
  id: Identifier;
  power: Power;
}

interface GroupMemberRecord {
  contactCardJson: string;
  access: string; /* Power.toString(): "relay" | "read" | "edit" | "admin" */
}

interface GroupDocumentRecord {
  id: AutomergeUrl;
  access: string; /* Power.toString() */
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
    contactCard: ContactCard;
    power: Power;
  }): Promise<void> {
    // Also grant the group document itself, so the member can read the
    // roster and call addDocument for their own documents later.
    await this.power.grant({
      id: args.group.url,
      member: args.contactCard,
      power: args.power,
    });

    // Written first, so the other authors see the member even if a grant below fails
    const idHex = uint8ArrayToHex(args.contactCard.id.toBytes());
    args.group.change((d) => {
      d.members[idHex] = {
        contactCardJson: args.contactCard.toJson(),
        access: args.power.toString(),
      };
    });

    await this.grantAuthored(args.group, args.contactCard, args.power);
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
        await this.grantAuthored(
          group,
          ContactCard.fromJson(member.contactCardJson),
          Power.fromString(member.access),
        );
      } catch (err) {
        console.warn("[groups] reconcile failed for a member:", err);
      }
    }
  }

  private async grantAuthored(
    group: DocHandle<Group>,
    member: ContactCard,
    memberPower: Power,
  ): Promise<void> {
    const me = this.identity.id("string");
    for (const doc of group.doc().documents) {
      if (doc.author !== me) continue;

      const docPower = Power.fromString(doc.access);
      const power = memberPower.atLeast(docPower) ? docPower : memberPower;
      // Not `hasAtLeast`: a member granted by someone else has the power but
      // no derivable key, so only a grant of our own counts
      const granted = await this.power.isGrantedBy({
        id: doc.id,
        member: member.id,
        issuer: me,
      });
      if (!granted) await this.power.grant({ id: doc.id, member, power });
    }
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
    for (const member of Object.values(args.group.doc().members)) {
      const memberPower = Power.fromString(member.access);
      await this.power.grant({
        id: args.id,
        member: ContactCard.fromJson(member.contactCardJson),
        power: memberPower.atLeast(args.power) ? args.power : memberPower,
      });
    }
    args.group.change((d) => {
      if (!d.documents.some((doc) => doc.id === args.id)) {
        d.documents.push({
          id: args.id,
          access: args.power.toString(),
          author: this.identity.id("string"),
        });
      }
    });
  }

  /** Returns all members of the group. */
  async members(group: DocHandle<Group>): Promise<GroupMember[]> {
    return Object.entries(group.doc().members).map(([idHex, member]) => ({
      id: new Identifier(hexToUint8Array(idHex)),
      power: Power.fromString(member.access),
    }));
  }
}
