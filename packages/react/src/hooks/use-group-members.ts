import type { GroupMember } from "zerno-core";

import { useZerno } from "../zerno-provider.js";
import { useAsyncEffect } from "./use-async-effect.js";
import { useKeyhiveVersion } from "./use-keyhive-version.js";

const NONE: GroupMember[] = [];

/**
 * The accounts in a group with their power. Empty while they load.
 *
 * @example
 * ```tsx
 * const members = useGroupMembers(group);
 * return members.map(({ id, power }) => (
 *   <li key={id}>
 *     {id}: {power.toString()}
 *   </li>
 * ));
 * ```
 */
export function useGroupMembers(group: string | undefined): GroupMember[] {
  const zerno = useZerno();
  const version = useKeyhiveVersion();

  return useAsyncEffect<GroupMember[]>(
    () => (group ? zerno.groups.members(group) : undefined),
    NONE,
    [group, zerno],
    version,
  );
}
