import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core";

const pending = new WeakMap<Zerno, Map<AutomergeUrl, Promise<unknown>>>();

/**
 * One shared promise per document for Suspense to wait on. It waits through
 * `unavailable`, since a document shared with us becomes readable once its
 * keys arrive.
 */
export function findReady<T>(
  zerno: Zerno,
  id: AutomergeUrl,
): Promise<DocHandle<T>> {
  let byUrl = pending.get(zerno);
  if (!byUrl) {
    byUrl = new Map();
    pending.set(zerno, byUrl);
  }

  let promise = byUrl.get(id) as Promise<DocHandle<T>> | undefined;
  if (!promise) {
    promise = zerno.documents.find<T>(id, {
      signal: new AbortController().signal,
    });
    byUrl.set(id, promise);
    promise.finally(() => byUrl.delete(id)).catch(() => {});
  }
  return promise;
}
