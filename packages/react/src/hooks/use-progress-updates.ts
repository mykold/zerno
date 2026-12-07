import { useEffect, useState } from "react";
import { useRepo } from "@automerge/react/slim";
import type { AnyDocumentId } from "@automerge/react/slim";

/**
 * Re-renders whenever the query of one of these documents changes state.
 *
 * The wrapped hooks read the repo's live handle while rendering, but give up
 * on a document that was unavailable when they asked. A document can still
 * arrive after that (decryption keys sync late, the author uploads it a
 * moment after sharing it), and its query turns ready in place, so a render
 * on that transition is all they need to pick it up.
 */
export function useProgressUpdates(
  ids: readonly (AnyDocumentId | undefined)[],
): void {
  const repo = useRepo();
  const [, forceRender] = useState({});
  const idsKey = ids.map((id) => id?.toString() ?? "").join("|");

  useEffect(() => {
    const unsubscribes: (() => void)[] = [];
    for (const id of idsKey.split("|")) {
      if (!id) continue;
      const query = repo.findWithProgress(id as AnyDocumentId);
      unsubscribes.push(query.subscribe(() => forceRender({})));
    }
    return () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    };
  }, [repo, idsKey]);
}
