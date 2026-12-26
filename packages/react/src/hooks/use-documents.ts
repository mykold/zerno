import { useMemo, useSyncExternalStore } from "react";
import type { Doc } from "@automerge/automerge/slim";
import type { AutomergeUrl } from "zerno-core";

import { useDocHandles } from "./use-doc-handles.js";
import type { UseDocHandlesParams } from "./use-doc-handles.js";

export type DocMap<T> = Map<AutomergeUrl, Doc<T>>;

const numbers = new WeakMap<object, number>();
let lastNumber = 0;

function numberOf(doc: object): number {
  let number = numbers.get(doc);
  if (number === undefined) {
    number = ++lastNumber;
    numbers.set(doc, number);
  }
  return number;
}

/**
 * Batch version of `useDocument` — subscribes to a set of documents at
 * once, e.g. rendering a channel list from an array of channel urls.
 * Documents that are not loaded yet are left out of the map.
 *
 * @example
 * ```tsx
 * const [channels] = useDocuments<Channel>(channelUrls); // Map<url, Doc<Channel>>
 * ```
 */
export function useDocuments<T>(
  ids: AutomergeUrl[],
  options?: UseDocHandlesParams,
): [DocMap<T>] {
  const handles = useDocHandles<T>(ids, options);

  // A document is a new object after every change, so their numbers identify
  // the map
  const version = useSyncExternalStore(
    (onChange) => {
      for (const handle of handles.values()) handle?.on("change", onChange);
      return () => {
        for (const handle of handles.values()) {
          handle?.removeListener("change", onChange);
        }
      };
    },
    () => {
      let version = "";
      for (const handle of handles.values()) {
        version += `${handle ? numberOf(handle.fullDoc()) : ""}|`;
      }
      return version;
    },
  );

  const docs = useMemo(() => {
    const docs: DocMap<T> = new Map();
    for (const [id, handle] of handles) {
      if (handle) docs.set(id, handle.fullDoc() as Doc<T>);
    }
    return docs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handles, version]);

  return [docs];
}
