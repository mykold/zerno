import { useEffect } from "react";
import type { AutomergeUrl } from "zerno-core";

import { useZerno } from "../ZernoProvider.js";

/**
 * TEMPORARY, native groups do this themselves: keeps granting the members of
 * a group the documents this agent authored, on every group or keyhive change.
 *
 * @example
 * ```tsx
 * useGroupReconcile(channel.groupUrl);
 * ```
 */
export function useGroupReconcile(url: AutomergeUrl | undefined): void {
  const zerno = useZerno();

  useEffect(() => {
    if (!url) return;

    let isMounted = true;
    let unsubscribe = () => {};

    zerno.groups.find(url).then(
      (group) => {
        if (!isMounted) return;

        // One run at a time, and a burst of changes during a run collapses
        // into a single follow-up run: keyhive emits an update per operation
        let isRunning = false;
        let isQueued = false;
        const reconcile = async () => {
          if (isRunning) {
            isQueued = true;
            return;
          }
          isRunning = true;
          do {
            isQueued = false;
            await zerno.groups.reconcile(group);
          } while (isQueued && isMounted);
          isRunning = false;
        };

        reconcile();
        group.on("change", reconcile);
        zerno.hive.emitter.on("update", reconcile);
        zerno.hive.networkAdapter.on("ingest-remote", reconcile);
        unsubscribe = () => {
          group.off("change", reconcile);
          zerno.hive.emitter.off("update", reconcile);
          zerno.hive.networkAdapter.off("ingest-remote", reconcile);
        };
      },
      (err) => console.warn("[useGroupReconcile] group not found:", err),
    );

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [url, zerno]);
}
