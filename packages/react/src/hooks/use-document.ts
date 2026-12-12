import { useCallback, useSyncExternalStore } from "react";
import type { ChangeFn, ChangeOptions, Doc } from "@automerge/automerge/slim";
import type { AutomergeUrl } from "zerno-core";

import { useDocHandle } from "./use-doc-handle.js";

export type UseDocumentChangeFn<T> = (
  changeFn: ChangeFn<T>,
  options?: ChangeOptions<T>,
) => Promise<void>;

export function useDocument<T>(
  id: AutomergeUrl,
  params: { suspense: true },
): [Doc<T>, UseDocumentChangeFn<T>];

export function useDocument<T>(
  id?: AutomergeUrl,
  params?: { suspense?: false },
): [Doc<T>, UseDocumentChangeFn<T>] | [undefined, UseDocumentChangeFn<T>];

/**
 * Subscribes to an Automerge document, re-rendering on every change.
 *
 * Use this for whole-document UI. If a component only reads one field,
 * prefer `useDocHandle` + `useDocSelector` so unrelated field changes
 * don't re-render it.
 *
 * @example
 * ```tsx
 * const [doc, changeDoc] = useDocument<Counter>(url);
 * if (!doc) return <Spinner />;
 * return <button onClick={() => changeDoc(d => d.count++)}>{doc.count}</button>;
 *
 * // or, to suspend instead of checking for `undefined`:
 * const [doc, changeDoc] = useDocument<Counter>(url, { suspense: true });
 * ```
 */
export function useDocument<T>(
  id?: AutomergeUrl,
  params?: { suspense?: boolean },
): [Doc<T> | undefined, UseDocumentChangeFn<T>] {
  const handle = useDocHandle<T>(id, params as { suspense?: false });

  const doc = useSyncExternalStore(
    (onChange) => {
      if (!handle) return () => {};
      handle.on("change", onChange);
      return () => void handle.removeListener("change", onChange);
    },
    () => handle?.fullDoc() as Doc<T> | undefined,
  );

  const changeDoc = useCallback<UseDocumentChangeFn<T>>(
    async (changeFn, options) => {
      if (!handle) throw new Error("The document is not loaded yet");
      await handle.change(changeFn, options);
    },
    [handle],
  );

  return [doc, changeDoc];
}
