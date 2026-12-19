import { useMemo, useSyncExternalStore } from "react";
import type { AutomergeUrl, DocHandle } from "zerno-core";

import { useZerno } from "../zerno-provider.js";
import { findReady } from "./find-ready.js";

export type DocHandleMap<T> = Map<AutomergeUrl, DocHandle<T> | undefined>;

export interface UseDocHandlesParams {
  suspense?: boolean;
}

/**
 * Batch version of `useDocHandle` — for services that mutate several
 * documents together, e.g. archiving every channel in a workspace.
 *
 * @example
 * ```tsx
 * const handles = useDocHandles<Channel>(channelUrls, { suspense: true });
 * handles.forEach((h) => h?.change((d) => { d.archived = true; }));
 * ```
 */
export function useDocHandles<T>(
  ids: AutomergeUrl[],
  options?: UseDocHandlesParams,
): DocHandleMap<T> {
  const zerno = useZerno();
  const idsKey = ids.join("|");
  const queries = useMemo(
    () => ids.map((id) => [id, zerno.repo.query<T>(id)] as const),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [zerno, idsKey],
  );

  // Ready handles never change, so the joined statuses identify the map
  const statuses = useSyncExternalStore(
    (onChange) => {
      const unsubscribes = queries.map(([, query]) =>
        query.subscribe(() => onChange()),
      );
      return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
    },
    () => queries.map(([, query]) => query.state().status).join("|"),
  );

  const handles = useMemo(() => {
    const handles: DocHandleMap<T> = new Map();
    for (const [id, query] of queries) {
      const state = query.state();
      handles.set(id, state.status === "ready" ? state.handle : undefined);
    }
    return handles;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queries, statuses]);

  if (options?.suspense) {
    const waiting: Promise<unknown>[] = [];
    for (const [id, handle] of handles) {
      if (!handle) waiting.push(findReady<T>(zerno, id));
    }
    if (waiting.length > 0) throw Promise.all(waiting);
  }
  return handles;
}
