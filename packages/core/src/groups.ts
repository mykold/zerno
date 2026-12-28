import type { AutomergeUrl, BinaryDocumentId } from "@automerge/automerge-repo";
import { stringifyAutomergeUrl } from "@automerge/automerge-repo";
import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";
import { MemberedId, Power } from "@keyhive/keyhive/slim";
import { fromHex } from "./bytes.js";
import { KeyhiveCache } from "./cache.js";
import { type AddedBy, addedBy, delegations, holdersOf } from "./delegations.js";
import { idOf, toDocumentId, toGroupId, toIdentifier } from "./ids.js";
import type { Member } from "./power.js";
import type { RecentWrites } from "./recent-writes.js";
import { waitFor } from "./wait-for.js";

export type GroupMember = Member;

export interface GroupDocument {
  url: AutomergeUrl;
  /** The device that made it, and nobody else could have */
  device: string;
}

export async function powerIn(
  local: LocalKeyhive,
  group: string,
  member: string,
): Promise<Power | undefined> {
  const members = await local.members(MemberedId.group(toGroupId(group)));
  return members?.find(({ who }) => idOf(who) === member)?.can;
}

/**
 * Groups of accounts. A document added to a group is shared with every member,
 * including the ones that join later, at the lower of the two powers: of the
 * member in the group, and of the group over the document.
 *
 * @example
 * ```ts
 * const group = await zerno.groups.create({ admin: me });
 * await zerno.groups.addDocument({ group, id: trip.url, power: Power.edit() });
 *
 * // May read the trip, also from devices that they link later
 * await zerno.groups.grant({ group, member: friend, power: Power.read() });
 *
 * // To give less than before, revoke and grant again
 * await zerno.groups.revoke({ group, member: friend });
 * ```
 */
export class GroupService {
  private readonly memberLists: KeyhiveCache<GroupMember[]>;
  private readonly documentLists: KeyhiveCache<GroupDocument[]>;
  private readonly holderLists: KeyhiveCache<Map<string, Set<string>>>;

  constructor(
    private readonly local: LocalKeyhive,
    private readonly recentWrites: RecentWrites,
  ) {
    this.memberLists = new KeyhiveCache(local);
    this.documentLists = new KeyhiveCache(local);
    this.holderLists = new KeyhiveCache(local);
  }

  /** Creates a group that every device of the account `admin` administers */
  async create(args: { admin: string }): Promise<string> {
    return idOf(await this.local.generateGroup([toIdentifier(args.admin)]));
  }

  /** Adds an account. Never lowers its power: revoke it first for that */
  async grant(args: {
    group: string;
    member: string;
    power: Power;
  }): Promise<void> {
    await this.local.addMember(
      toIdentifier(args.member),
      MemberedId.group(toGroupId(args.group)),
      args.power,
    );
  }

  /** Removes a member. What they have already received stays with them */
  async revoke(args: { group: string; member: string }): Promise<void> {
    await this.local.revokeMember(
      toIdentifier(args.member),
      true,
      MemberedId.group(toGroupId(args.group)),
    );
  }

  /** The accounts in the group. Invites are not listed */
  async members(group: string): Promise<GroupMember[]> {
    return await this.memberLists.get(group, () => this.loadMembers(group));
  }

  private async loadMembers(group: string): Promise<GroupMember[]> {
    const found = await this.local.members(MemberedId.group(toGroupId(group)));
    const members: GroupMember[] = [];
    for (const { who, can } of found ?? []) {
      // The device that created the group is in it too, its account covers it
      const principal = await this.local.getPrincipal(who);
      if (!principal.isGroup) continue;
      members.push({ id: idOf(who), power: can });
    }
    return members;
  }

  /**
   * Who let a member in first. `undefined` for the one who created the group,
   * and when several people changed the power of the member since: keyhive does
   * not keep which of them came first. For `through` see {@link holders}.
   */
  async addedBy(args: {
    group: string;
    member: string;
    through?: string;
  }): Promise<AddedBy | undefined> {
    const { group, member, through = group } = args;
    const found = await delegations(this.local, toIdentifier(through));
    return addedBy({ group, member }, found);
  }

  /** The power of an account or an invite, `undefined` if it is not in the group */
  async getPower(args: {
    group: string;
    member: string;
  }): Promise<Power | undefined> {
    return await powerIn(this.local, args.group, args.member);
  }

  /**
   * Shares a document with the group. A new one is shared right away with
   * `documents.create(value, { group, power })`.
   */
  async addDocument(args: {
    group: string;
    id: AutomergeUrl;
    power: Power;
  }): Promise<void> {
    const added = this.local.addMember(
      toIdentifier(args.group),
      MemberedId.document(toDocumentId(args.id)),
      args.power,
    );
    this.recentWrites.shared(args.id);
    await added;
  }

  /** Everyone in the group `member` gets into `group`, with at most `power` */
  async addGroup(args: {
    group: string;
    member: string;
    power: Power;
  }): Promise<void> {
    await this.grant(args);
  }

  /** The documents added to the group itself, and which device made each */
  async documents(group: string): Promise<GroupDocument[]> {
    return await this.documentLists.get(group, () => this.loadDocuments(group));
  }

  private async loadDocuments(group: string): Promise<GroupDocument[]> {
    const id = toIdentifier(group);
    if (!(await this.local.hasAgent(id))) return [];
    const found = await delegations(this.local, id);

    // See `PowerService.maker`
    const makers = new Map<string, Set<string>>();
    for (const { subject, issuer, delegate } of found) {
      if (subject !== issuer) continue;
      makers.set(subject, (makers.get(subject) ?? new Set()).add(delegate));
    }
    const documents = new Map<string, GroupDocument>();
    for (const { subject, delegate } of found) {
      const [device, ...others] = makers.get(subject) ?? [];
      if (delegate !== group || !device || others.length > 0) continue;
      const documentId = fromHex(subject) as BinaryDocumentId;
      const url = stringifyAutomergeUrl({ documentId });
      documents.set(subject, { url, device });
    }
    return [...documents.values()];
  }

  /**
   * The devices and accounts that ever had at least `power` in the group, also
   * those who left. A device comes with its accounts.
   *
   * It looks through everything the group reaches. With thousands of documents
   * ask `through` another group that this one is in and that has few.
   */
  async holders(args: {
    group: string;
    power: Power;
    through?: string;
  }): Promise<Map<string, Set<string>>> {
    const { group, power, through = group } = args;
    return await this.holderLists.get(
      `${group}:${power.toString()}:${through}`,
      async () =>
        holdersOf(
          group,
          power,
          await delegations(this.local, toIdentifier(through)),
        ),
    );
  }

  /** Resolves once this device has heard of the group */
  async known(group: string, signal?: AbortSignal): Promise<void> {
    const id = toIdentifier(group);
    await waitFor(
      this.local,
      async () => (await this.local.hasAgent(id)) || undefined,
      signal,
    );
  }
}
