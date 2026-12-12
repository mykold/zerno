import { useMemo, useSyncExternalStore } from "react";
import { useRepo } from "@automerge/react/slim";
import type { AnyDocumentId } from "@automerge/react/slim";
import type { FindProgress } from "@automerge/automerge-repo/slim";

/**
 * Uses the repo to monitor the progress of a document, so a component can
 * tell a document that is still loading from one that is unavailable.
 */
export function useDocumentProgress(
  id?: AnyDocumentId,
): FindProgress<unknown>["state"] | undefined {
  const repo = useRepo();

  const query = useMemo(() => {
    if (!id) return null;
    return repo.findWithProgress(id);
  }, [repo, id]);

  return useSyncExternalStore(
    (onChange) => {
      if (!query) return () => {};
      return query.subscribe(() => onChange());
    },
    () => (query ? query.peek().state : undefined),
  );
}
