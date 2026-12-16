import type { AutomergeUrl } from "@automerge/automerge-repo";
import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";
import { GroupId, Identifier, MemberedId, Power } from "@keyhive/keyhive/slim";
import type { Account } from "./accounts.js";
import { fromHex, toHex } from "./bytes.js";
import { documentId, sanitazeIdentifier } from "./power.js";

export interface GroupMember {
  id: Identifier;
  power: Power;
  /** Who signed the delegation: a device, or an invite identity */
  addedBy?: Identifier;
}

export function sanitazeGroupId(group: GroupId | string): GroupId {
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

  constructor(private readonly local: LocalKeyhive) {
    local.onChange(() => this.membersCache.clear());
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
      MemberedId.group(sanitazeGroupId(args.group)),
      args.power,
    );
  }

  async revoke(args: {
    group: GroupId | string;
    member: Identifier | string;
  }): Promise<void> {
    await this.local.revokeMember(
      sanitazeIdentifier(args.member),
      true,
      MemberedId.group(sanitazeGroupId(args.group)),
    );
  }

  async addDocument(args: {
    group: GroupId | string;
    id: AutomergeUrl;
    power: Power;
  }): Promise<void> {
    await this.local.addMember(
      sanitazeGroupId(args.group).toIdentifier(),
      MemberedId.document(documentId(args.id)),
      args.power,
    );
  }

  /** The accounts in the group. The device that created it is left out, its account covers it. */
  async members(group: GroupId | string): Promise<GroupMember[]> {
    const groupId = sanitazeGroupId(group);
    const key = toHex(groupId.toBytes());
    let members = this.membersCache.get(key);
    if (!members) {
      members = this.loadMembers(groupId);
      this.membersCache.set(key, members);
    }
    return await members;
  }

  private async loadMembers(groupId: GroupId): Promise<GroupMember[]> {
    return await this.local.queue.run(async () => {
      const keyhive = this.local.keyhive();
      const found = await keyhive.getGroup(groupId);
      if (!found) return [];

      const members: GroupMember[] = [];
      for (const member of await found.members()) {
        const principal = await keyhive.getPrincipal(member.who);
        if (!principal.isGroup) continue;
        members.push({
          id: member.who,
          power: member.can,
          addedBy: member.proof.delegation?.issuer,
        });
      }
      return members;
    });
  }
}
