import type {
  AutomergeUrl,
  BinaryDocumentId,
} from "@automerge/automerge-repo";
import { stringifyAutomergeUrl } from "@automerge/automerge-repo";
import {
  Access as Power,
  ContactCard,
  GroupId,
  Identifier,
} from "@automerge/automerge-repo-keyhive";
import type {
  AutomergeRepoKeyhive,
  Group as Account,
} from "@automerge/automerge-repo-keyhive";
import { uint8ArrayToHex } from "@automerge/automerge-repo-keyhive/dist/utilities.js";
import type { IdentityService } from "./identity.js";
import { sanitazeIdentifier } from "./power.js";

export type { Account };

function toBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (Array.isArray(value)) return Uint8Array.from(value);
  return (value as { toBytes(): Uint8Array }).toBytes();
}

function encodeCode(id: Uint8Array, events: Uint8Array[]): string {
  let length = id.length;
  for (const event of events) length += 4 + event.length;

  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  bytes.set(id, 0);
  let offset = id.length;
  for (const event of events) {
    view.setUint32(offset, event.length);
    bytes.set(event, offset + 4);
    offset += 4 + event.length;
  }

  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeCode(code: string): { id: Uint8Array; events: Uint8Array[] } {
  try {
    const bytes = Uint8Array.from(atob(code), (char) => char.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    const events: Uint8Array[] = [];
    let offset = 32;
    while (offset < bytes.length) {
      const length = view.getUint32(offset);
      events.push(bytes.slice(offset + 4, offset + 4 + length));
      offset += 4 + length;
    }
    return { id: bytes.slice(0, 32), events };
  } catch (cause) {
    throw new Error("Invalid account code", { cause });
  }
}

export class AccountService {
  constructor(
    private readonly hive: AutomergeRepoKeyhive,
    private readonly identity: IdentityService,
  ) {}

  async create(): Promise<Account> {
    return await this.hive.generateGroup([]);
  }

  async find(id: Identifier | string): Promise<Account> {
    const bytes = sanitazeIdentifier(id).toBytes();
    const account = await this.hive.keyhive.getGroup(new GroupId(bytes));
    if (!account) throw new Error("Account not found");
    return account;
  }

  async link(args: {
    account: Account;
    contactCard: ContactCard;
  }): Promise<void> {
    await this.hive.receiveContactCard(args.contactCard);
    const agent = await this.hive.keyhive.getAgent(args.contactCard.id);
    if (!agent) throw new Error("Device not found");

    await this.hive.keyhive.addMember(
      agent,
      args.account.toMembered(),
      Power.admin(),
      [],
    );
    this.hive.networkAdapter.syncKeyhive();
  }

  async unlink(args: {
    account: Account;
    device: Identifier | string;
  }): Promise<void> {
    const agent = await this.hive.keyhive.getAgent(
      sanitazeIdentifier(args.device),
    );
    if (!agent) throw new Error("Device not found");

    await this.hive.keyhive.revokeMember(agent, true, args.account.toMembered());
    this.hive.networkAdapter.syncKeyhive();
  }

  async devices(account: Account): Promise<Identifier[]> {
    const devices: Identifier[] = [];
    for (const member of await account.members()) {
      if (member.who.isGroup()) continue;
      if (!member.can.atLeast(Power.admin())) continue;
      devices.push(member.who.id);
    }
    return devices;
  }

  async isMine(account: Account): Promise<boolean> {
    const me = this.identity.id("string");
    for (const device of await this.devices(account)) {
      if (uint8ArrayToHex(device.toBytes()) === me) return true;
    }
    return false;
  }

  /**
   * What someone needs to share documents with the account: its roster and one
   * prekey per device. The roster comes with the account's first document.
   */
  async code(account: Account): Promise<string> {
    const id = uint8ArrayToHex(account.id.toBytes());
    const events: Uint8Array[] = [];

    const ops = await this.hive.keyhive.membershipOpsForAgent(
      account.toAgent(),
    );
    for (const op of ops.values()) {
      const signed =
        op.tryIntoSignedDelegation() ?? op.tryIntoSignedRevocation();
      if (!signed) continue;
      if (uint8ArrayToHex(signed.subjectId.toBytes()) !== id) continue;
      events.push(toBytes(op));
    }

    for (const device of await this.devices(account)) {
      const agent = await this.hive.keyhive.getAgent(device);
      if (!agent) continue;
      const [prekey] = (await agent.keyOps()).values();
      if (prekey) events.push(toBytes(prekey));
    }

    return encodeCode(account.id.toBytes(), events);
  }

  async receive(code: string): Promise<Account> {
    const { id, events } = decodeCode(code);
    await this.hive.keyhive.ingestEventsBytes(events);
    return await this.find(uint8ArrayToHex(id));
  }

  async reachable(): Promise<AutomergeUrl[]> {
    const urls: AutomergeUrl[] = [];
    for (const summary of await this.hive.keyhive.reachableDocs()) {
      const documentId = summary.doc.doc_id.toBytes() as BinaryDocumentId;
      urls.push(stringifyAutomergeUrl({ documentId }));
    }
    return urls;
  }
}

export function accountId(account: Account): string {
  return uint8ArrayToHex(account.id.toBytes());
}

