import { Power, toHex } from "zerno-core";
import type { AutomergeUrl } from "zerno-core";

import { useZerno } from "../zerno-provider.js";
import { useAsyncEffect } from "./use-async-effect.js";
import { useKeyhiveVersion } from "./use-keyhive-version.js";

/**
 * Lists everyone with at least `power` on a document, e.g. rendering a
 * member list or a "3 members" count in a channel header.
 *
 * @example
 * ```tsx
 * const members = useMembers(channel.url, Power.edit());
 * ```
 */
export function useMembers(
  id: AutomergeUrl | undefined,
  power: Power = Power.read(),
): { id: string; power: Power }[] {
  const zerno = useZerno();
  const version = useKeyhiveVersion();

  return useAsyncEffect<{ id: string; power: Power }[]>(
    () => {
      if (!id) return undefined;
      return zerno.power
        .membersWithPower({ id, power })
        .then((members) =>
          members.map((member) => ({
            id: toHex(member.id.toBytes()),
            power: member.power,
          })),
        )
        .catch((err) => {
          console.error("Failed to fetch Keyhive members:", err);
          throw err;
        });
    },
    [],
    [id, zerno],
    version,
  );
}
