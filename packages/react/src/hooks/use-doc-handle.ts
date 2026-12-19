import { useMemo, useSyncExternalStore } from "react";
import type { AutomergeUrl, DocHandle } from "zerno-core";

import { useZerno } from "../zerno-provider.js";
import { findReady } from "./find-ready.js";

export interface UseDocHandleSuspendingParams {
  suspense: true;
}

export interface UseDocHandleSynchronousParams {
  suspense?: false;
}

export function useDocHandle<T>(
  id: AutomergeUrl,
  params: UseDocHandleSuspendingParams,
): DocHandle<T>;

export function useDocHandle<T>(
  id?: AutomergeUrl,
  params?: UseDocHandleSynchronousParams,
): DocHandle<T> | undefined;

/**
 * Returns a `DocHandle<T>` without subscribing the component to its changes.
 * Waits while the document is unavailable, e.g. until its keys arrive.
 *
 * Pass this into mutation functions or services (`handle.change(...)`) where
 * you don't want every keystroke or remote edit to re-render the component.
 * Pair with `useDocSelector` when you also need to read a slice of it.
 *
 * @example
 * ```tsx
 * const handle = useDocHandle<TaskList>(url, { suspense: true });
 * const addTask = (title: string) =>
 *   handle.change((d) => d.tasks.push({ title }));
 * ```
 */
export function useDocHandle<T>(
  id?: AutomergeUrl,
  params?: UseDocHandleSuspendingParams | UseDocHandleSynchronousParams,
): DocHandle<T> | undefined {
  const zerno = useZerno();
  const query = useMemo(
    () => (id ? zerno.repo.query<T>(id) : undefined),
    [zerno, id],
  );
  const state = useSyncExternalStore(
    (onChange) => query?.subscribe(() => onChange()) ?? (() => {}),
    () => query?.state(),
  );

  if (state?.status === "ready") return state.handle;
  if (state?.status === "failed") throw state.error;
  if (!params?.suspense || !id) return undefined;
  throw findReady<T>(zerno, id);
}
