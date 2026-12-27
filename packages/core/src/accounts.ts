import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";
import {
  DocumentId,
  type Group,
  MemberedId,
  Power,
} from "@keyhive/keyhive/slim";
import { fromBase64, fromHex, toBase64, toHex } from "./bytes.js";
import {
  delegations,
  isMemberWithout,
  type Delegation,
} from "./delegations.js";
import type { IdentityService } from "./identity.js";
import { idOf, toGroupId, toIdentifier } from "./ids.js";

async function pipe(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

async function encodeCode(
  id: Uint8Array,
  events: Uint8Array[],
): Promise<string> {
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

/**
 * An account is a person: a keyhive group whose admins are their devices. What
 * the account has power over, every device has, also the ones linked later.
 *
 * @example
 * ```ts
 * const me = await zerno.accounts.create();
 *
 * // Another device of yours sends its contact card, and this one links it
 * await zerno.accounts.link({ account: me, contactCard });
 *
 * // What others need to share something with you
 * const code = await zerno.accounts.code(me);
 * ```
 */
export class AccountService {
  constructor(
    private readonly local: LocalKeyhive,
    private readonly identity: IdentityService,
  ) {}

  /** Creates an account with this device in it */
  async create(): Promise<string> {
    return idOf(await this.local.generateGroup([]));
  }

  private async group(account: string): Promise<Group> {
    const group = await this.local.queue.run(() =>
      this.local.keyhive().getGroup(toGroupId(account)),
    );
    if (!group) throw new Error("Account not found");
    return group;
  }

  /** Adds another device by its contact card */
  async link(args: { account: string; contactCard: string }): Promise<void> {
    const device = await this.identity.receive(args.contactCard);
    await this.local.addMember(
      toIdentifier(device),
      MemberedId.group(toGroupId(args.account)),
      Power.admin(),
    );
  }

  /**
   * Whether this device can remove `device`. Not if it was linked by it, also
   * through others: it would remove itself, and everyone linked the same way.
   */
  async canUnlink(args: { account: string; device: string }): Promise<boolean> {
    const { account, device } = args;
    const found = await delegations(this.local, toIdentifier(account));
    const member = this.identity.id;
    return isMemberWithout({ id: account, member, without: device }, found);
  }

  /**
   * Removes a device, see {@link canUnlink}, also from the groups that it
   * created. What it has already received stays on it, and so does its power
   * over the documents that it created.
   */
  async unlink(args: { account: string; device: string }): Promise<void> {
    if (!(await this.canUnlink(args))) {
      throw new Error("This device was linked by the one you are removing");
    }
    const found = await delegations(this.local, toIdentifier(args.account));
    await this.takeOverMembers(args, found);
    // First, so a device that is still in the list can be removed once more
    await this.leaveCreatedGroups(args, found);
    await this.local.revokeMember(
      toIdentifier(args.device),
      true,
      MemberedId.group(toGroupId(args.account)),
    );
  }

  /**
   * Whoever the device added to a group or a document would leave with it, and
   * so would those they added. So this device adds them all once more.
   */
  private async takeOverMembers(
    args: { account: string; device: string },
    found: Delegation[],
  ): Promise<void> {
    const subjects = new Set<string>();
    const made = new Set<string>();
    for (const { subject, issuer, delegate, isRevoked } of found) {
      if (issuer === args.device && !isRevoked) subjects.add(subject);
      if (issuer === subject && delegate === args.device) made.add(subject);
    }
    subjects.delete(args.account);

    for (const subject of subjects) {
      // Its power there does not come from the account
      if (made.has(subject)) continue;
      const membered = await this.membered(subject);
      const members = (await this.local.members(membered)) ?? [];
      const own = members.find(({ who }) => idOf(who) === args.account);
      for (const { who, can } of members) {
        const id = idOf(who);
        if (id === args.account || id === args.device) continue;
        if (!own?.can.atLeast(can)) continue;
        await this.local.addMember(toIdentifier(id), membered, can);
      }
    }
  }

  /** The device that creates a group is in it itself, next to its account */
  private async leaveCreatedGroups(
    args: { account: string; device: string },
    found: Delegation[],
  ): Promise<void> {
    const { account, device } = args;
    for (const { subject, issuer, delegate, isRevoked } of found) {
      if (issuer !== subject || delegate !== device || isRevoked) continue;
      if (subject === account || !(await this.isGroup(subject))) continue;
      const without = { id: subject, member: account, without: device };
      if (!isMemberWithout(without, found)) continue;
      await this.local.revokeMember(
        toIdentifier(device),
        true,
        MemberedId.group(toGroupId(subject)),
      );
    }
  }

  private async isGroup(id: string): Promise<boolean> {
    return await this.local.queue.run(() =>
      this.local.keyhive().hasGroup(toGroupId(id)),
    );
  }

  private async membered(id: string): Promise<MemberedId> {
    if (await this.isGroup(id)) return MemberedId.group(toGroupId(id));
    return MemberedId.document(new DocumentId(fromHex(id)));
  }

  /** The devices of the account */
  async devices(account: string): Promise<string[]> {
    const group = await this.group(account);
    return await this.local.queue.run(async () => {
      const keyhive = this.local.keyhive();
      const devices: string[] = [];
      for (const { who, can } of await group.members()) {
        if (!can.atLeast(Power.admin())) continue;
        const principal = await keyhive.getPrincipal(who);
        if (principal.isIndividual) devices.push(idOf(who));
      }
      return devices;
    });
  }

  /**
   * Which of `accounts` the device is of, or was before it was unlinked. With
   * `power.maker` it says who wrote a document.
   */
  async owner(args: {
    device: string;
    accounts: Iterable<string>;
  }): Promise<string | undefined> {
    const known: string[] = [];
    for (const account of args.accounts) {
      if (await this.local.hasAgent(toIdentifier(account))) known.push(account);
    }
    for (const account of known) {
      if ((await this.devices(account)).includes(args.device)) return account;
    }
    for (const account of known) {
      const found = await delegations(this.local, toIdentifier(account));
      const had = found.some(
        ({ subject, delegate }) =>
          subject === account && delegate === args.device,
      );
      if (had) return account;
    }
    return undefined;
  }

  /**
   * What someone needs to share documents with the account: the delegations of
   * its current devices and one prekey of each. It does not grow with the
   * number of documents or with the history of devices.
   */
  async code(account: string): Promise<string> {
    const events = await this.events(account);
    return await encodeCode(toGroupId(account).toBytes(), events);
  }

  /** @internal The keyhive events in {@link code} */
  async events(account: string): Promise<Uint8Array[]> {
    const group = await this.group(account);
    // Not `eventsForAgent`, which also has the keys of every document
    return await this.local.queue.run(async () => {
      const keyhive = this.local.keyhive();
      const principal = await keyhive.getPrincipal(group.id);
      const membership = [
        ...(await keyhive.membershipOpsForAgent(principal)).values(),
      ];
      const revoked = new Set<string>();
      for (const event of membership) {
        const revocation = event.asSignedRevocation()?.revocation;
        if (revocation) revoked.add(toHex(revocation.revoked));
      }

      const members = await group.members();
      const current = new Set([group.id.toString()]);
      for (const member of members) current.add(member.who.toString());

      const events: Uint8Array[] = [];
      for (const event of membership) {
        const signed = event.asSignedDelegation();
        const delegation = signed?.delegation;
        if (!signed || !delegation) continue;
        if (signed.subjectId?.toString() !== group.id.toString()) continue;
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

  /** Takes someone's {@link code} and returns the id of their account */
  async receive(code: string): Promise<string> {
    const { id, events } = await decodeCode(code);
    await this.local.queue.run(() =>
      this.local.keyhive().ingestEventsBytes(events),
    );
    const account = toHex(id);
    await this.group(account);
    return account;
  }

  /** The accounts this device is or was in. None before it is linked to one */
  async mine(): Promise<string[]> {
    const device = this.identity.id;
    const found = await delegations(this.local, toIdentifier(device));
    const mine = new Set<string>();
    for (const { subject, delegate } of found) {
      if (delegate !== device || mine.has(subject)) continue;
      // The others are documents that it made
      if (await this.isGroup(subject)) mine.add(subject);
    }
    return [...mine];
  }
}
