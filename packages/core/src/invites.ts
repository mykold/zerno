import {
  KeyhiveBackend,
  type LocalKeyhive,
} from "@automerge/automerge-repo-keyhive";
import type { NetworkAdapter } from "@automerge/automerge-repo-subduction";
import {
  GroupId,
  Identifier,
  MemberedId,
  Power,
} from "@keyhive/keyhive/slim";
import type { Account, AccountService } from "./accounts.js";
import { fromHex, toHex } from "./bytes.js";
import { sanitazeGroupId } from "./groups.js";
import { MemoryStorageAdapter } from "./memory-storage.js";

const KEY_LENGTH = 32;
const PREKEY_ENTRY_LENGTH = 64;

export interface Invite {
  /** The invite identity, hex */
  id: string;
  /** Its signing key and the prekey secrets of its contact card */
  secret: Uint8Array;
}

export class InviteUsedError extends Error {
  constructor() {
    super("This invite has already been used");
  }
}

export class InviteRevokedError extends Error {
  constructor() {
    super("This invite was revoked");
  }
}

/** Resolves with the first defined result of `check`, run now and on every keyhive change */
function waitFor<T>(
  local: LocalKeyhive,
  check: () => Promise<T | undefined>,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    let isRunning = false;
    let isQueued = false;

    const stop = () => {
      unsubscribe();
      signal?.removeEventListener("abort", abort);
    };
    const abort = () => {
      stop();
      reject(signal!.reason);
    };
    const run = async () => {
      if (isRunning) {
        isQueued = true;
        return;
      }
      isRunning = true;
      try {
        do {
          isQueued = false;
          const value = await check();
          if (value !== undefined) {
            stop();
            resolve(value);
            return;
          }
        } while (isQueued);
      } catch (error) {
        stop();
        reject(error);
      }
      isRunning = false;
    };

    const unsubscribe = local.onChange(run);
    signal?.addEventListener("abort", abort);
    run();
  });
}

/**
 * Invites let one person join a group without exchanging account codes. An
 * invite is a throwaway keyhive identity in the group; whoever holds its
 * secret assumes it and adds their own account. Each invite is for one
 * person: a second redemption of the same identity misses the keys of
 * documents added after the first one.
 */
export class InviteService {
  constructor(
    private readonly local: LocalKeyhive,
    private readonly accounts: AccountService,
  ) {}

  async create(args: {
    group: GroupId | string;
    power: Power;
  }): Promise<Invite> {
    const key = crypto.getRandomValues(new Uint8Array(KEY_LENGTH));
    const backend = await KeyhiveBackend.load({
      signingKey: key,
      storage: new MemoryStorageAdapter(),
      network: [],
    });
    const local = backend.keyhive();
    const card = await local.contactCard();
    const exported = await local.queue.run(() =>
      local.keyhive().exportPrekeySecrets(),
    );
    await backend.close();

    // The export is a count byte and entries of a public and a secret key;
    // the invite needs only the ones its contact card announces
    const cardHex = toHex(card.toBytes());
    const entries: Uint8Array[] = [];
    for (let at = 1; at < exported.length; at += PREKEY_ENTRY_LENGTH) {
      const entry = exported.slice(at, at + PREKEY_ENTRY_LENGTH);
      if (cardHex.includes(toHex(entry.slice(0, 32)))) entries.push(entry);
    }
    exported.fill(0);

    const secret = new Uint8Array(
      KEY_LENGTH + 1 + entries.length * PREKEY_ENTRY_LENGTH,
    );
    secret.set(key, 0);
    secret[KEY_LENGTH] = entries.length;
    for (const [i, entry] of entries.entries()) {
      secret.set(entry, KEY_LENGTH + 1 + i * PREKEY_ENTRY_LENGTH);
    }

    await this.local.receiveContactCard(card);
    await this.local.addMember(
      card.id,
      MemberedId.group(sanitazeGroupId(args.group)),
      args.power,
    );
    return { id: toHex(card.id.toBytes()), secret };
  }

  /**
   * Assumes the invite, waits until it is in the group, adds `account` with the
   * invite's power and waits until this replica sees the account there.
   * Rejects with {@link InviteUsedError} if the invite already let someone in,
   * and with {@link InviteRevokedError} once it sees the invite revoked. A
   * used invite its creator revoked since looks revoked: the revocation signs
   * the member in again, without the invite.
   */
  async redeem(args: {
    group: GroupId | string;
    secret: Uint8Array;
    account: Account;
    network: NetworkAdapter[];
    relays: Uint8Array[];
    signal?: AbortSignal;
  }): Promise<void> {
    const group = sanitazeGroupId(args.group);
    const events = await this.accounts.events(args.account);
    const backend = await KeyhiveBackend.load({
      signingKey: args.secret.slice(0, KEY_LENGTH),
      storage: new MemoryStorageAdapter(),
      network: args.network,
      relays: args.relays,
    });
    try {
      const local = backend.keyhive();
      await local.queue.run(() =>
        local.keyhive().importPrekeySecrets(args.secret.slice(KEY_LENGTH)),
      );
      const id = await local.queue.run(
        async () => (await local.keyhive().individual()).id,
      );
      const invite = new Identifier(id.toBytes());

      const power = await waitFor(
        local,
        async () => {
          const known = await local.queue.run(
            async () => !!(await local.keyhive().getGroup(group)),
          );
          if (!known) return undefined;
          if (await joinedBy(local, group, invite)) throw new InviteUsedError();
          const power = await powerIn(local, group, invite);
          if (power) return power;
          if (await wasAdded(local, group, invite)) {
            throw new InviteRevokedError();
          }
          return undefined;
        },
        args.signal,
      );

      await local.queue.run(() => local.keyhive().ingestEventsBytes(events));
      await local.addMember(args.account.id, MemberedId.group(group), power);
      await waitFor(
        this.local,
        async () => (await powerIn(this.local, group, args.account.id)) && true,
        args.signal,
      );
    } finally {
      await backend.close();
    }
  }

  /** The account (hex) the invite let into the group, if it was used */
  async joinedBy(args: {
    group: GroupId | string;
    id: Identifier | string;
  }): Promise<string | undefined> {
    let id = args.id;
    if (typeof id === "string") id = new Identifier(fromHex(id));
    const account = await joinedBy(this.local, sanitazeGroupId(args.group), id);
    return account && toHex(account.toBytes());
  }
}

async function joinedBy(
  local: LocalKeyhive,
  group: GroupId,
  invite: Identifier,
): Promise<Identifier | undefined> {
  return await local.queue.run(async () => {
    const keyhive = local.keyhive();
    const principal = await keyhive.getPrincipal(group.toIdentifier());
    for (const event of (await keyhive.membershipOpsForAgent(principal)).values()) {
      const delegation = event.asSignedDelegation()?.delegation;
      if (!delegation) continue;
      if (delegation.issuer.toString() !== invite.toString()) continue;
      if (delegation.delegate.toString() === invite.toString()) continue;
      return new Identifier(delegation.delegate.toBytes());
    }
    return undefined;
  });
}

/** Whether `member` was ever added to the group, revoked since or not */
async function wasAdded(
  local: LocalKeyhive,
  group: GroupId,
  member: Identifier,
): Promise<boolean> {
  return await local.queue.run(async () => {
    const keyhive = local.keyhive();
    const principal = await keyhive.getPrincipal(group.toIdentifier());
    for (const event of (await keyhive.membershipOpsForAgent(principal)).values()) {
      const delegation = event.asSignedDelegation()?.delegation;
      if (delegation?.delegate.toString() === member.toString()) return true;
    }
    return false;
  });
}

async function powerIn(
  local: LocalKeyhive,
  group: GroupId,
  member: Identifier,
): Promise<Power | undefined> {
  return await local.queue.run(async () => {
    const found = await local.keyhive().getGroup(group);
    if (!found) return undefined;
    for (const membership of await found.members()) {
      if (membership.who.toString() === member.toString()) return membership.can;
    }
    return undefined;
  });
}
