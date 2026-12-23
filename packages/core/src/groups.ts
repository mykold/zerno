import type { AutomergeUrl, BinaryDocumentId } from "@automerge/automerge-repo";
import { stringifyAutomergeUrl } from "@automerge/automerge-repo";
import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";
import { GroupId, Identifier, MemberedId, Power } from "@keyhive/keyhive/slim";
import type { Account } from "./accounts.js";
import { fromHex, toHex } from "./bytes.js";
import { delegations, holdersOf } from "./delegations.js";
import { documentId, toIdentifier } from "./power.js";

export interface GroupMember {
  id: Identifier;
  power: Power;
  /** Who signed the delegation: a device, or an invite identity */
  addedBy?: Identifier;
}

export interface GroupDocument {
  url: AutomergeUrl;
  /** The device that made it, and nobody else could have */
  device: string;
}

export function toGroupId(group: GroupId | string): GroupId {
  if (typeof group !== "string") return group;
  return new GroupId(fromHex(group));
}

/**
 * A keyhive group of accounts. A document added to the group is shared with
 * every member, including the ones that join later, at the lower of the two
 * powers.
 */
export class GroupService {
  private readonly membersCache = new Map<string, Promise<GroupMember[]>>();

  private readonly documentsCache = new Map<string, Promise<GroupDocument[]>>();
  private readonly holdersCache = new Map<
    string,
    Promise<Map<string, Set<string>>>
  >();

  constructor(private readonly local: LocalKeyhive) {
    local.onChange(() => {
      this.membersCache.clear();
      this.documentsCache.clear();
      this.holdersCache.clear();
    });
  }

  /** Creates a group administered by every device of `admin` */
  async create(args: { admin: Account }): Promise<string> {
    const group = await this.local.generateGroup([args.admin.id]);
    return toHex(group.toBytes());
  }

  async grant(args: {
    group: GroupId | string;
    member: Account;
    power: Power;
  }): Promise<void> {
    await this.local.addMember(
      args.member.id,
      MemberedId.group(toGroupId(args.group)),
      args.power,
    );
  }

  async revoke(args: {
    group: GroupId | string;
    member: Identifier | string;
  }): Promise<void> {
    await this.local.revokeMember(
      toIdentifier(args.member),
      true,
      MemberedId.group(toGroupId(args.group)),
    );
  }

  async addDocument(args: {
    group: GroupId | string;
    id: AutomergeUrl;
    power: Power;
  }): Promise<void> {
    await this.local.addMember(
      toGroupId(args.group).toIdentifier(),
      MemberedId.document(documentId(args.id)),
      args.power,
    );
  }

  /** Everyone in `member` gets into `group`, at the lower of the two powers */
  async addGroup(args: {
    group: GroupId | string;
    member: GroupId | string;
    power: Power;
  }): Promise<void> {
    await this.local.addMember(
      toGroupId(args.member).toIdentifier(),
      MemberedId.group(toGroupId(args.group)),
      args.power,
    );
  }

  /** The documents added to the group itself, whoever added them */
  async documents(group: GroupId | string): Promise<GroupDocument[]> {
    const groupId = toGroupId(group);
    const key = toHex(groupId.toBytes());
    let documents = this.documentsCache.get(key);
    if (!documents) {
      documents = this.loadDocuments(groupId);
      this.documentsCache.set(key, documents);
    }
    return await documents;
  }

  private async loadDocuments(groupId: GroupId): Promise<GroupDocument[]> {
    const group = toHex(groupId.toBytes());
    if (!(await this.local.hasAgent(groupId.toIdentifier()))) return [];
    const found = await delegations(this.local, groupId.toIdentifier());

    // A document signs its first delegation itself, to the device that makes it
    const makers = new Map<string, string>();
    for (const { subject, issuer, delegate } of found) {
      if (subject === issuer) makers.set(subject, delegate);
    }
    const documents = new Map<string, GroupDocument>();
    for (const { subject, delegate } of found) {
      const device = makers.get(subject);
      if (delegate !== group || !device) continue;
      const documentId = fromHex(subject) as BinaryDocumentId;
      documents.set(subject, {
        url: stringifyAutomergeUrl({ documentId }),
        device,
      });
    }
    return [...documents.values()];
  }

  /**
   * The devices and accounts that ever had at least `power` in the group, also
   * the ones that are gone from it. A device comes with its accounts.
   *
   * It looks through everything the group reaches. With thousands of documents
   * ask `through` another group that this one is in and that has few.
   */
  async holders(args: {
    group: GroupId | string;
    power: Power;
    through?: GroupId | string;
  }): Promise<Map<string, Set<string>>> {
    const group = toHex(toGroupId(args.group).toBytes());
    const from = toGroupId(args.through ?? args.group).toIdentifier();
    const key = `${group}:${args.power.toString()}:${from.toString()}`;
    let holders = this.holdersCache.get(key);
    if (!holders) {
      holders = delegations(this.local, from).then((found) =>
        holdersOf(group, args.power, found),
      );
      this.holdersCache.set(key, holders);
    }
    return await holders;
  }

  /** Resolves once this device has heard of the group */
  async known(group: GroupId | string): Promise<void> {
    const id = toGroupId(group).toIdentifier();
    if (await this.local.hasAgent(id)) return;
    await new Promise<void>((resolve, reject) => {
      const check = () => {
        this.local.hasAgent(id).then((isKnown) => {
          if (!isKnown) return;
          stop();
          resolve();
        }, reject);
      };
      const stop = this.local.onChange(check);
      check();
    });
  }

  /** The accounts in the group. The device that created it is left out, its account covers it. */
  async members(group: GroupId | string): Promise<GroupMember[]> {
    const groupId = toGroupId(group);
    const key = toHex(groupId.toBytes());
    let members = this.membersCache.get(key);
    if (!members) {
      members = this.loadMembers(groupId);
      this.membersCache.set(key, members);
    }
    return await members;
  }

  private async loadMembers(groupId: GroupId): Promise<GroupMember[]> {
    const found = await this.local.members(MemberedId.group(groupId));
    const members: GroupMember[] = [];
    for (const member of found ?? []) {
      const principal = await this.local.getPrincipal(member.who);
      if (!principal.isGroup) continue;
      members.push({
        id: member.who,
        power: member.can,
        addedBy: member.proof.delegation?.issuer,
      });
    }
    return members;
  }
}
