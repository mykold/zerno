import {
  KeyhiveBackend,
  type LocalKeyhive,
} from "@automerge/automerge-repo-keyhive";
import type { NetworkAdapter } from "@automerge/automerge-repo-subduction";
import { type ContactCard, MemberedId, type Power } from "@keyhive/keyhive/slim";
import type { AccountService } from "./accounts.js";
import { toHex } from "./bytes.js";
import { delegations } from "./delegations.js";
import { powerIn } from "./groups.js";
import { idOf, toGroupId, toIdentifier } from "./ids.js";
import { waitFor } from "./wait-for.js";

const KEY_LENGTH = 32;
const PREKEY_ENTRY_LENGTH = 64;

export interface Invite {
  /** The id of the invite, a member of the group until it is revoked */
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

/**
 * Invites let one person join a group without exchanging account codes. An
 * invite is a throwaway keyhive identity in the group; whoever holds its
 * secret assumes it and adds their own account. Each invite is for one
 * person: a second redemption of the same identity misses the keys of
 * documents added after the first one.
 *
 * @example
 * ```ts
 * // Put both into a link: whoever opens it can join once
 * const { secret } = await zerno.invites.create({ group, power: Power.edit() });
 *
 * // On the other side
 * const account = await zerno.accounts.create();
 * await zerno.invites.redeem({ group, secret, account, network, relays });
 * ```
 */
export class InviteService {
  constructor(
    private readonly local: LocalKeyhive,
    private readonly accounts: AccountService,
  ) {}

  /** Adds an invite to the group. Whoever gets `secret` can join with `power` */
  async create(args: { group: string; power: Power }): Promise<Invite> {
    const key = crypto.getRandomValues(new Uint8Array(KEY_LENGTH));
    const backend = await KeyhiveBackend.load({ signingKey: key });
    const local = backend.keyhive();
    const card = await local.contactCard();
    const exported = await local.queue.run(() =>
      local.keyhive().exportPrekeySecrets(),
    );
    await backend.close();

    const secret = packSecret(key, announcedPrekeys(card, exported));
    exported.fill(0);

    await this.local.receiveContactCard(card);
    await this.local.addMember(
      card.id,
      MemberedId.group(toGroupId(args.group)),
      args.power,
    );
    return { id: idOf(card.id), secret };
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
    group: string;
    secret: Uint8Array;
    account: string;
    network: NetworkAdapter[];
    relays: Uint8Array[];
    signal?: AbortSignal;
  }): Promise<void> {
    const { group } = args;
    const events = await this.accounts.events(args.account);
    const backend = await KeyhiveBackend.load({
      signingKey: args.secret.slice(0, KEY_LENGTH),
      network: args.network,
      relays: args.relays,
    });
    try {
      const local = backend.keyhive();
      await local.importPrekeySecrets(args.secret.slice(KEY_LENGTH));
      const invite = idOf(local.id);

      const power = await waitFor(
        local,
        async () => {
          if (!(await local.hasAgent(toIdentifier(group)))) return undefined;
          if (await joinedBy(local, group, invite)) throw new InviteUsedError();
          const power = await powerIn(local, group, invite);
          if (power) return power;
          const found = await delegations(local, toIdentifier(group));
          if (found.some(({ delegate }) => delegate === invite)) {
            throw new InviteRevokedError();
          }
          return undefined;
        },
        args.signal,
      );

      await local.queue.run(() => local.keyhive().ingestEventsBytes(events));
      await local.addMember(
        toIdentifier(args.account),
        MemberedId.group(toGroupId(group)),
        power,
      );
      await waitFor(
        this.local,
        async () => (await powerIn(this.local, group, args.account)) && true,
        args.signal,
      );
    } finally {
      await backend.close();
    }
  }

  /** The account that the invite let into the group, if it was used */
  async joinedBy(args: {
    group: string;
    id: string;
  }): Promise<string | undefined> {
    return await joinedBy(this.local, args.group, args.id);
  }
}

/** Those that the contact card announces, the invite needs no others */
function announcedPrekeys(
  card: ContactCard,
  exported: Uint8Array /* A count byte, then public and secret keys */,
): Uint8Array[] {
  const cardHex = toHex(card.toBytes());
  const entries: Uint8Array[] = [];
  for (let at = 1; at < exported.length; at += PREKEY_ENTRY_LENGTH) {
    const entry = exported.slice(at, at + PREKEY_ENTRY_LENGTH);
    const publicKey = toHex(entry.slice(0, KEY_LENGTH));
    if (cardHex.includes(publicKey)) entries.push(entry);
  }
  return entries;
}

/** The signing key, then the prekeys the way keyhive exports them */
function packSecret(key: Uint8Array, prekeys: Uint8Array[]): Uint8Array {
  const secret = new Uint8Array(
    KEY_LENGTH + 1 + prekeys.length * PREKEY_ENTRY_LENGTH,
  );
  secret.set(key, 0);
  secret[KEY_LENGTH] = prekeys.length;
  for (const [i, prekey] of prekeys.entries()) {
    secret.set(prekey, KEY_LENGTH + 1 + i * PREKEY_ENTRY_LENGTH);
  }
  return secret;
}

async function joinedBy(
  local: LocalKeyhive,
  group: string,
  invite: string,
): Promise<string | undefined> {
  const found = await delegations(local, toIdentifier(group));
  for (const { issuer, delegate } of found) {
    if (issuer === invite && delegate !== invite) return delegate;
  }
  return undefined;
}
