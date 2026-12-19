import { toHex } from "zerno-core";
import type { Power } from "zerno-core";

export interface GroupMember {
  id: string;
  power: Power;
  addedBy?: string;
}

import { useZerno } from "../zerno-provider.js";
import { useAsyncEffect } from "./use-async-effect.js";
import { useKeyhiveVersion } from "./use-keyhive-version.js";

/** The accounts in a group with their power, ids in hex */
export function useGroupMembers(
  group: string | undefined,
): GroupMember[] {
  const zerno = useZerno();
  const version = useKeyhiveVersion();

  return useAsyncEffect<GroupMember[]>(
    () => {
      if (!group) return undefined;
      return zerno.groups.members(group).then((members) =>
        members.map((member) => ({
          id: toHex(member.id.toBytes()),
          power: member.power,
          addedBy: member.addedBy && toHex(member.addedBy.toBytes()),
        })),
      );
    },
    [],
    [group, zerno],
    version,
  );
}
