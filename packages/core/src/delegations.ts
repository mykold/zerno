import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";
import { Power, type Identifier } from "@keyhive/keyhive/slim";
import { toHex } from "./bytes.js";

/** Who was given power over what. All ids are hex */
export interface Delegation {
  subject: string;
  delegate: string;
  issuer: string;
  power: Power;
}

/** Every delegation behind what `id` is or reaches, the revoked ones included */
export async function delegations(
  local: LocalKeyhive,
  id: Identifier,
): Promise<Delegation[]> {
  return await local.queue.run(async () => {
    const keyhive = local.keyhive();
    const principal = await keyhive.getPrincipal(id);
    const events = await keyhive.membershipOpsForAgent(principal);
    const found: Delegation[] = [];
    for (const event of events.values()) {
      const delegation = event.asSignedDelegation()?.delegation;
      if (!delegation) continue;
      found.push({
        subject: toHex(delegation.subject.toBytes()),
        delegate: toHex(delegation.delegate.toBytes()),
        issuer: toHex(delegation.issuer.toBytes()),
        power: delegation.can,
      });
    }
    return found;
  });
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
