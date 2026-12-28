import type { AutomergeUrl } from "@automerge/automerge-repo";
import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";
import { MemberedId, Power } from "@keyhive/keyhive/slim";
import { KeyhiveCache } from "./cache.js";
import { idOf, toDocumentId, toIdentifier } from "./ids.js";
import type { RecentWrites } from "./recent-writes.js";

export interface Member {
  id: string;
  power: Power;
}

/**
 * Who can do what with one document. To share many documents with the same
 * people use a group.
 *
 * @example
 * ```ts
 * const id = trip.url;
 * await zerno.power.grant({ id, member: friend, power: Power.edit() });
 *
 * const power = await zerno.power.getPower({ id, member: friend });
 * if (power?.atLeast(Power.edit())) console.log("They can change it");
 * ```
 */
export class PowerService {
  private readonly powers: KeyhiveCache<Power | undefined>;
  private readonly memberLists: KeyhiveCache<Member[]>;

  constructor(
    private readonly local: LocalKeyhive,
    private readonly recentWrites: RecentWrites,
  ) {
    this.powers = new KeyhiveCache(local);
    this.memberLists = new KeyhiveCache(local);
  }

  /** Gives a device or an account power over the document. Never lowers it */
  async grant(args: {
    id: AutomergeUrl;
    member: string;
    power: Power;
  }): Promise<void> {
    const added = this.local.addMember(
      toIdentifier(args.member),
      MemberedId.document(toDocumentId(args.id)),
      args.power,
    );
    this.recentWrites.shared(args.id);
    await added;
  }

  /** Takes all the power over the document from the member */
  async revoke(args: { id: AutomergeUrl; member: string }): Promise<void> {
    await this.local.revokeMember(
      toIdentifier(args.member),
      true,
      MemberedId.document(toDocumentId(args.id)),
    );
  }

  /** The devices with power over the document, directly or through groups */
  async members(id: AutomergeUrl): Promise<Member[]> {
    return await this.memberLists.get(id, async () => {
      const found = await this.local.docMemberCapabilities(toDocumentId(id));
      return found.map(({ who, can }) => ({ id: idOf(who.id), power: can }));
    });
  }

  /** The power of a device or an account, `undefined` if it has none */
  async getPower(args: {
    id: AutomergeUrl;
    member: string;
  }): Promise<Power | undefined> {
    return await this.powers.get(`${args.id}:${args.member}`, () =>
      this.local.accessForDoc(toIdentifier(args.member), toDocumentId(args.id)),
    );
  }

  /** Whether a device or an account has at least this power */
  async hasAtLeast(args: {
    id: AutomergeUrl;
    member: string;
    power: Power;
  }): Promise<boolean> {
    const power = await this.getPower(args);
    return power?.atLeast(args.power) ?? false;
  }

  /**
   * The device that made the document: a document signs its first delegation
   * itself, so nobody can make one in the name of someone else. `undefined`
   * while the document is unknown, or if it names several devices, which only
   * a dishonest client does.
   */
  async maker(id: AutomergeUrl): Promise<string | undefined> {
    const documentId = toDocumentId(id);
    const document = idOf(documentId);
    const makers = new Set<string>();
    const members = await this.local.members(MemberedId.document(documentId));
    for (const { who, proof } of members ?? []) {
      const issuer = proof.delegation?.issuer;
      if (issuer && idOf(issuer) === document) makers.add(idOf(who));
    }
    const [maker] = makers;
    return makers.size === 1 ? maker : undefined;
  }
}
