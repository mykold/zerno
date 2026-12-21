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
import { documentId, toIdentifier } from "./power.js";

/** A keyhive group whose admins are the devices of one person */
export type Account = Group;

export interface Creator {
  /** `undefined` if none of the accounts asked about has the device */
  account?: string;
  device: string;
}

async function pipe(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

async function encodeCode(id: Uint8Array, events: Uint8Array[]): Promise<string> {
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
  return toBase64(await pipe(bytes, new CompressionStream("deflate-raw")));
}

async function decodeCode(
  code: string,
): Promise<{ id: Uint8Array; events: Uint8Array[] }> {
  try {
    const bytes = await pipe(
      fromBase64(code.trim()),
      new DecompressionStream("deflate-raw"),
    );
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
  constructor(private readonly local: LocalKeyhive) {}

  async create(): Promise<Account> {
    const id = await this.local.generateGroup([]);
    return await this.find(id.toIdentifier());
  }

  async find(id: Identifier | string): Promise<Account> {
    const groupId = new GroupId(toIdentifier(id).toBytes());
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
      toIdentifier(args.device),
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

  /** Every device the account has ever had, also the unlinked ones */
  private async pastDevices(account: string): Promise<Set<string>> {
    const devices = new Set<string>();
    await this.local.queue.run(async () => {
      const keyhive = this.local.keyhive();
      const principal = await keyhive.getPrincipal(toIdentifier(account));
      const membership = await keyhive.membershipOpsForAgent(principal);
      for (const event of membership.values()) {
        const signed = event.asSignedDelegation();
        if (!signed?.delegation || !signed.subjectId) continue;
        if (toHex(signed.subjectId.toBytes()) !== account) continue;
        devices.add(toHex(signed.delegation.delegate.toBytes()));
      }
    });
    return devices;
  }

  /**
   * Which of `accounts` made the document. A document signs its first
   * delegation itself, to the device that creates it, so nobody can make one
   * in the name of someone else. Returns `undefined` while the document is
   * unknown.
   */
  async creator(args: {
    id: AutomergeUrl;
    accounts: Iterable<string>;
  }): Promise<Creator | undefined> {
    const id = documentId(args.id);
    const document = toHex(id.toBytes());
    const members = await this.local.members(MemberedId.document(id));

    const creators: string[] = [];
    for (const member of members ?? []) {
      const issuer = member.proof.delegation?.issuer;
      if (!issuer || toHex(issuer.toBytes()) !== document) continue;
      creators.push(toHex(member.who.toBytes()));
    }
    const [device] = creators;
    if (!device) return undefined;

    const accounts: string[] = [];
    for (const id of args.accounts) {
      const isKnown = await this.local.hasAgent(toIdentifier(id));
      if (isKnown) accounts.push(id);
    }
    for (const account of accounts) {
      const devices = await this.devices(await this.find(account));
      const current = new Set(devices.map((id) => toHex(id.toBytes())));
      if (creators.every((id) => current.has(id))) return { account, device };
    }
    for (const account of accounts) {
      const past = await this.pastDevices(account);
      if (creators.every((id) => past.has(id))) return { account, device };
    }
    return { device };
  }

  /**
   * What someone needs to share documents with the account: the delegations of
   * its current devices and one prekey of each. Not `eventsForAgent`, which
   * also carries the key operations of every document the account reaches, and
   * not the history of linked and removed devices: both only grow.
   */
  async code(account: Account): Promise<string> {
    return await encodeCode(account.id.toBytes(), await this.events(account));
  }

  /** The keyhive events of {@link code}: what another keyhive needs to add the account */
  async events(account: Account): Promise<Uint8Array[]> {
    return await this.local.queue.run(async () => {
      const keyhive = this.local.keyhive();
      const principal = await keyhive.getPrincipal(account.id);
      const membership = [
        ...(await keyhive.membershipOpsForAgent(principal)).values(),
      ];
      const revoked = new Set<string>();
      for (const event of membership) {
        const revocation = event.asSignedRevocation()?.revocation;
        if (revocation) revoked.add(toHex(revocation.revoked));
      }

      const members = await account.members();
      const current = new Set([account.id.toString()]);
      for (const member of members) current.add(member.who.toString());

      const events: Uint8Array[] = [];
      for (const event of membership) {
        const signed = event.asSignedDelegation();
        const delegation = signed?.delegation;
        if (!signed || !delegation) continue;
        if (signed.subjectId?.toString() !== account.id.toString()) continue;
        if (revoked.has(toHex(signed.id))) continue;
        if (!current.has(delegation.delegate.toString())) continue;
        if (!current.has(delegation.issuer.toString())) continue;
        events.push(event.toBytes());
      }
      for (const member of members) {
        const device = await keyhive.getPrincipal(member.who);
        const [prekey] = (await device.keyOps()).values();
        if (prekey) events.push(prekey);
      }
      return events;
    });
  }

  async receive(code: string): Promise<Account> {
    const { id, events } = await decodeCode(code);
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
