import type { Power, AutomergeUrl } from "zerno-core";

import { useZerno } from "../zerno-provider.js";
import { useAsyncEffect } from "./use-async-effect.js";
import { useKeyhiveVersion } from "./use-keyhive-version.js";

/**
 * The current user's power over a document — gate UI on it, e.g.
 * hiding the message input when you only have read power. `undefined`
 * while it loads, `null` once you have none.
 *
 * @example
 * ```tsx
 * const power = usePower(channel.url);
 * if (!power?.atLeast(Power.edit())) return null;
 * ```
 */
export function usePower(
  id: AutomergeUrl | undefined,
): Power | null | undefined {
  const zerno = useZerno();
  const version = useKeyhiveVersion();

  return useAsyncEffect<Power | null | undefined>(
    () => {
      if (!id) return undefined;
      return zerno.power
        .getPower({ id, member: zerno.identity.id() })
        .then((power) => power ?? null)
        .catch((err) => {
          console.error("Failed to fetch Keyhive power:", err);
          throw err;
        });
    },
    undefined,
    [id, zerno],
    version,
  );
}
