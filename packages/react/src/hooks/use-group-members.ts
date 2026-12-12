import { toHex } from "zerno-core";
import type { Power } from "zerno-core";

import { useZerno } from "../ZernoProvider.js";
import { useAsyncEffect } from "./use-async-effect.js";
import { useKeyhiveVersion } from "./use-keyhive-version.js";

/** The accounts in a group (hex id) with their power */
export function useGroupMembers(
  group: string | undefined,
): { id: string; power: Power }[] {
  const zerno = useZerno();
  const version = useKeyhiveVersion();

  return useAsyncEffect<{ id: string; power: Power }[]>(
    () => {
      if (!group) return undefined;
      return zerno.groups.members(group).then((members) =>
        members.map((member) => ({
          id: toHex(member.id.toBytes()),
          power: member.power,
        })),
      );
    },
    [],
    [group, zerno],
    version,
  );
}
