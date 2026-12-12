import { useMemo } from "react";
import { Power } from "zerno-core";
import type { AutomergeUrl, Group } from "zerno-core";

import { useDocument } from "./use-document.js";

export function useGroupMembers(
  url: AutomergeUrl | undefined,
): { id: string; power: Power }[] {
  const [group] = useDocument<Group>(url, { suspense: false });

  return useMemo(() => {
    const members: { id: string; power: Power }[] = [];
    if (!group) return members;
    for (const [id, member] of Object.entries(group.members)) {
      members.push({ id, power: Power.fromString(member.power) });
    }
    return members;
  }, [group]);
}
