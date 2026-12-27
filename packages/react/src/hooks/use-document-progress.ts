import { useMemo, useSyncExternalStore } from "react";
import type { AutomergeUrl } from "zerno-core";

import { useZerno } from "../zerno-provider.js";

export type DocumentProgress =
  | "loading"
  | "ready"
  | "unavailable"
  | "deleted"
  | "unloaded"
  | "failed";

/**
 * Monitors the progress of a document, so a component can tell a document
 * that is still loading from one that is unavailable (e.g. its keys have not
 * arrived yet).
 *
 * @example
 * ```tsx
 * const progress = useDocumentProgress(url);
 * if (progress === "unavailable") return <p>Waiting for access</p>;
 * ```
 */
export function useDocumentProgress(
  id?: AutomergeUrl,
): DocumentProgress | undefined {
  const zerno = useZerno();
  const query = useMemo(
    () => (id ? zerno.repo.query(id) : undefined),
    [zerno, id],
  );

  return useSyncExternalStore(
    (onChange) => query?.subscribe(() => onChange()) ?? (() => {}),
    () => query?.state().status,
  );
}
