import { useEffect, useState } from "react";
import type { DependencyList } from "react";

/**
 * Runs an async effect and stores its resolved value, discarding results
 * that resolve after the effect re-runs or unmounts (stale deps/unmount).
 *
 * `deps` name what is fetched, so changing them shows `fallback` until the
 * new value arrives. `version` only refetches the same thing and keeps the
 * last value meanwhile, so a keyhive update does not flash the fallback.
 */
export function useAsyncEffect<T>(
  fetcher: () => Promise<T> | undefined,
  fallback: T,
  deps: DependencyList,
  version: unknown,
): T {
  const [result, setResult] = useState<{ deps: DependencyList; value: T }>();
  useEffect(() => {
    let isMounted = true;
    fetcher()?.then(
      (value) => {
        if (isMounted) setResult({ deps, value });
      },
      () => {
        if (isMounted) setResult({ deps, value: fallback });
      },
    );
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  if (!result) return fallback;
  for (const [i, dep] of deps.entries()) {
    if (!Object.is(dep, result.deps[i])) return fallback;
  }
  return result.value;
}
