// TODO(self-removals): delete this file once every account that lost its
// devices is back and nobody is left on a build from before 2026-12-24
import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";
import type { StorageAdapter } from "@automerge/automerge-repo-subduction";
import {
  CiphertextStore,
  Keyhive,
  Signer,
  type Event,
} from "@keyhive/keyhive/slim";
import { toHex } from "./bytes.js";
import { isMemberWithout, type Delegation } from "./delegations.js";
import { idOf, toGroupId, toIdentifier } from "./ids.js";

const ARCHIVE_KEY = "keyhive/archive";
const SECRETS_KEY = "keyhive/prekey-secrets";
const SIGNING_KEY = "keyhive/signing-key";
const EVENTS_PREFIX = "keyhive/events/";
const IGNORED_PREFIX = "keyhive/ignored/";
const BACKUP_PREFIX = "keyhive/before-repair/";

/**
 * A device could remove the one that linked it. That took away its own power as
 * well, and that of every device linked the same way, so the account had none.
 * Such a removal does not count: it is left out of what is stored, and
 * {@link ignoreEvents} keeps it out when others send it again.
 */
export async function repairAccounts(
  local: LocalKeyhive,
  storage: StorageAdapter,
): Promise<boolean> {
  return await local.queue.run(async () => {
    const keyhive = local.keyhive();
    const events = await reachableEvents(keyhive);
    const removals = await findSelfRemovals(keyhive, events);
    if (removals.size === 0) return false;

    const all = new Map<string, Uint8Array>();
    for (const event of events) {
      all.set(toHex(event.toBytes()), event.toBytes());
    }
    const { events: others } = await keyhive.allAgentEvents();
    for (const bytes of others.values()) all.set(toHex(bytes), bytes);
    for (const removal of removals.keys()) all.delete(removal);

    const stored = [ARCHIVE_KEY, SECRETS_KEY, SIGNING_KEY];
    const [archive, secrets, key] = await storage.loadMany(stored);
    const repaired = await Keyhive.init(
      Signer.memorySignerFromBytes(key!),
      CiphertextStore.newInMemory(),
      () => {},
    );
    await repaired.importPrekeySecrets(await keyhive.exportPrekeySecrets());
    await repaired.ingestEventsBytes([...all.values()]);

    const entries: [string, Uint8Array][] = [
      [ARCHIVE_KEY, (await repaired.toArchive()).toBytes()],
      [SECRETS_KEY, await repaired.exportPrekeySecrets()],
    ];
    const [hasBackup] = await storage.list(BACKUP_PREFIX);
    if (!hasBackup && archive && secrets) {
      entries.push([`${BACKUP_PREFIX}archive`, archive]);
      entries.push([`${BACKUP_PREFIX}prekey-secrets`, secrets]);
    }
    for (const [name, bytes] of removals) {
      entries.push([`${IGNORED_PREFIX}${await hash(name)}`, bytes]);
    }
    await storage.saveBatch(entries);

    const waiting: string[] = [];
    for (const [name, bytes] of await storage.loadPrefix(EVENTS_PREFIX)) {
      if (removals.has(toHex(bytes))) waiting.push(name);
    }
    await storage.removeBatch(waiting);
    return true;
  });
}

/** Others may still have the removals and send them with everything else */
export async function ignoreEvents(
  local: LocalKeyhive,
  storage: StorageAdapter,
): Promise<void> {
  const ignored = new Set<string>();
  for (const [, bytes] of await storage.loadPrefix(IGNORED_PREFIX)) {
    ignored.add(toHex(bytes));
  }
  if (ignored.size === 0) return;
  // Subduction holds this very object and calls it for all that comes in
  const access = local.access();
  const ingest = access.ingestEvents;
  access.ingestEvents = (events) =>
    ingest(events.filter((event) => !ignored.has(toHex(event))));
}

async function hash(name: string): Promise<string> {
  const bytes = new TextEncoder().encode(name);
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}

/** The changes of powers that concern this device and the accounts it was in */
async function reachableEvents(keyhive: Keyhive): Promise<Event[]> {
  const events = new Map<string, Event>();
  const add = async (id: string) => {
    const principal = await keyhive.getPrincipal(toIdentifier(id));
    const found = await keyhive.membershipOpsForAgent(principal);
    for (const event of found.values()) {
      events.set(toHex(event.toBytes()), event);
    }
  };

  const device = idOf(keyhive.id);
  await add(device);
  for (const event of [...events.values()]) {
    const delegation = event.asSignedDelegation()?.delegation;
    if (!delegation || idOf(delegation.delegate) !== device) continue;
    const subject = idOf(delegation.subject);
    if (await keyhive.hasGroup(toGroupId(subject))) await add(subject);
  }
  return [...events.values()];
}

/** By their bytes in hex */
async function findSelfRemovals(
  keyhive: Keyhive,
  events: Event[],
): Promise<Map<string, Uint8Array>> {
  const byId = new Map<string, Delegation>();
  const bySubject = new Map<string, Delegation[]>();
  for (const event of events) {
    const signed = event.asSignedDelegation();
    const delegation = signed?.delegation;
    if (!signed || !delegation) continue;
    const found: Delegation = {
      subject: idOf(delegation.subject),
      delegate: idOf(delegation.delegate),
      issuer: idOf(delegation.issuer),
      power: delegation.can,
      isRevoked: false,
    };
    byId.set(toHex(signed.id), found);
    const others = bySubject.get(found.subject) ?? [];
    others.push(found);
    bySubject.set(found.subject, others);
  }

  const removals = new Map<string, Uint8Array>();
  for (const event of events) {
    const revocation = event.asSignedRevocation()?.revocation;
    const revoked = revocation && byId.get(toHex(revocation.revoked));
    if (!revoked) continue;
    const { subject: id, delegate: without } = revoked;
    const member = idOf(revocation.issuer);
    const found = bySubject.get(id)!;
    // In a channel a device acts for its account, which is not looked at here
    const isDirect = found.some(({ delegate }) => delegate === member);
    if (!isDirect || member === without) continue;
    if (!(await keyhive.hasGroup(toGroupId(id)))) continue;
    if (isMemberWithout({ id, member, without }, found)) continue;
    removals.set(toHex(event.toBytes()), event.toBytes());
  }
  return removals;
}
