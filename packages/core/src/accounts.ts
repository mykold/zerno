import type { AutomergeUrl, BinaryDocumentId } from "@automerge/automerge-repo";
import { stringifyAutomergeUrl } from "@automerge/automerge-repo";
import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";
import {
  ContactCard,
  Group,
  GroupId,
  Identifier,
  MemberedId,
  Power,
} from "@keyhive/keyhive/slim";
import { fromBase64, toBase64, toHex } from "./bytes.js";
import type { IdentityService } from "./identity.js";
import { sanitazeIdentifier } from "./power.js";

/** A keyhive group whose admins are the devices of one person */
export type Account = Group;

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
  return toBase64(bytes);
}

function decodeCode(code: string): { id: Uint8Array; events: Uint8Array[] } {
  try {
    const bytes = fromBase64(code);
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
    private readonly local: LocalKeyhive,
    private readonly identity: IdentityService,
  ) {}

  async create(): Promise<Account> {
    const id = await this.local.generateGroup([]);
    return await this.find(id.toIdentifier());
  }

  async find(id: Identifier | string): Promise<Account> {
    const groupId = new GroupId(sanitazeIdentifier(id).toBytes());
    const account = await this.local.queue.run(() =>
      this.local.keyhive().getGroup(groupId),
    );
    if (!account) throw new Error("Account not found");
    return account;
  }

  async link(args: {
    account: Account;
    contactCard: ContactCard;
  }): Promise<void> {
    await this.local.receiveContactCard(args.contactCard);
    await this.local.addMember(
      args.contactCard.id,
      MemberedId.group(args.account.groupId),
      Power.admin(),
    );
  }

  async unlink(args: {
    account: Account;
    device: Identifier | string;
  }): Promise<void> {
    await this.local.revokeMember(
      sanitazeIdentifier(args.device),
      true,
      MemberedId.group(args.account.groupId),
    );
  }

  async devices(account: Account): Promise<Identifier[]> {
    return await this.local.queue.run(async () => {
      const keyhive = this.local.keyhive();
      const devices: Identifier[] = [];
      for (const member of await account.members()) {
        if (!member.can.atLeast(Power.admin())) continue;
        const principal = await keyhive.getPrincipal(member.who);
        if (!principal.isIndividual) continue;
        devices.push(member.who);
      }
      return devices;
    });
  }

  async isMine(account: Account): Promise<boolean> {
    const me = this.identity.id("string");
    for (const device of await this.devices(account)) {
      if (toHex(device.toBytes()) === me) return true;
    }
    return false;
  }

  /**
   * What someone needs to share documents with the account: its roster and the
   * prekeys of its devices.
   */
  async code(account: Account): Promise<string> {
    const events = await this.local.queue.run(async () => {
      const keyhive = this.local.keyhive();
      const principal = await keyhive.getPrincipal(account.id);
      const events: Uint8Array[] = [];
      for (const event of (await keyhive.eventsForAgent(principal)).values()) {
        events.push(event as Uint8Array);
      }
      return events;
    });
    return encodeCode(account.id.toBytes(), events);
  }

  async receive(code: string): Promise<Account> {
    const { id, events } = decodeCode(code);
    await this.local.queue.run(() =>
      this.local.keyhive().ingestEventsBytes(events),
    );
    return await this.find(new Identifier(id));
  }

  async reachable(): Promise<AutomergeUrl[]> {
    const urls: AutomergeUrl[] = [];
    for (const summary of await this.local.reachableDocs()) {
      const documentId = summary.doc.docId.toBytes() as BinaryDocumentId;
      urls.push(stringifyAutomergeUrl({ documentId }));
    }
    return urls;
  }
}

export function accountId(account: Account): string {
  return toHex(account.id.toBytes());
}
