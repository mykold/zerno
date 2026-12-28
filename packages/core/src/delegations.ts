import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";
import type { Identifier, Power } from "@keyhive/keyhive/slim";
import { toHex } from "./bytes.js";
import { idOf } from "./ids.js";

/** `issuer` gave `delegate` power over `subject`. All ids are hex */
export interface Delegation {
  subject: string;
  delegate: string;
  issuer: string;
  power: Power;
  isRevoked: boolean;
}

/** Which delegation a revocation ends, by the ids of both: slow to decode, never changes */
const revokedBy = new Map<string, string>();

/** Every delegation behind what `id` is or reaches, the revoked ones included */
export async function delegations(
  local: LocalKeyhive,
  id: Identifier,
): Promise<Delegation[]> {
  return await local.queue.run(async () => {
    const keyhive = local.keyhive();
    const principal = await keyhive.getPrincipal(id);
    const events = await keyhive.membershipOpsForAgent(principal);
    const revoked = new Set<string>();
    for (const event of events.values()) {
      const signed = event.asSignedRevocation();
      if (!signed) continue;
      const id = toHex(signed.id);
      let delegation = revokedBy.get(id);
      if (delegation === undefined) {
        const revocation = signed.revocation;
        if (!revocation) continue;
        delegation = toHex(revocation.revoked);
        revokedBy.set(id, delegation);
      }
      revoked.add(delegation);
    }

    const found: Delegation[] = [];
    for (const event of events.values()) {
      const signed = event.asSignedDelegation();
      const delegation = signed?.delegation;
      if (!signed || !delegation) continue;
      found.push({
        subject: idOf(delegation.subject),
        delegate: idOf(delegation.delegate),
        issuer: idOf(delegation.issuer),
        power: delegation.can,
        isRevoked: revoked.has(toHex(signed.id)),
      });
    }
    return found;
  });
}

/**
 * Whether `member` keeps its power over `id` once `without` is revoked. Power
 * is a chain: whoever got theirs from the one revoked loses it as well.
 */
export function isMemberWithout(
  args: { id: string; member: string; without: string },
  delegations: Delegation[],
): boolean {
  const reached = new Set([args.id]);
  // A set also goes through what is added on the way
  for (const giver of reached) {
    for (const { subject, issuer, delegate, isRevoked } of delegations) {
      if (subject !== args.id || issuer !== giver || isRevoked) continue;
      if (delegate !== args.without) reached.add(delegate);
    }
  }
  return reached.has(args.member);
}

/**
 * Everyone who ever had at least `power` over `id`, directly or through
 * groups, with those who gave it to them: the groups they are in
 */
export function holdersOf(
  id: string,
  power: Power,
  delegations: Delegation[],
): Map<string, Set<string>> {
  const bySubject = new Map<string, string[]>();
  for (const { subject, delegate, power: given } of delegations) {
    if (!given.atLeast(power)) continue;
    const delegates = bySubject.get(subject) ?? [];
    delegates.push(delegate);
    bySubject.set(subject, delegates);
  }

  const holders = new Map([[id, new Set<string>()]]);
  // A map also goes through what is added on the way
  for (const [subject] of holders) {
    for (const delegate of bySubject.get(subject) ?? []) {
      const givers = holders.get(delegate) ?? new Set();
      holders.set(delegate, givers.add(subject));
    }
  }
  return holders;
}
