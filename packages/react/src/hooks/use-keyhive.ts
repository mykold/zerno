import { useEffect, useState } from "react";

import { useKeyhiveVersion } from "./use-keyhive-version.js";

function isSame(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => isSame(item, b[i]));
  }
  if (a instanceof Set && b instanceof Set) {
    return a.size === b.size && [...a].every((item) => b.has(item));
  }
  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    return [...a].every(([key, value]) => isSame(value, b.get(key)));
  }
  if (isPlain(a) && isPlain(b)) {
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    return keys.every((key) => isSame(a[key], b[key]));
  }
  return false;
}

function isPlain(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  return Object.getPrototypeOf(value) === Object.prototype;
}

/**
 * What `ask` answers, asked again whenever keyhive changes or `ask` does, so
 * wrap it in `useCallback`. The last answer stays until there is another one,
 * and an equal one is the same object.
 *
 * @example
 * ```tsx
 * const ask = useCallback(() => zerno.groups.members(group), [zerno, group]);
 * const members = useKeyhive(ask, []);
 * ```
 */
export function useKeyhive<T>(ask: () => Promise<T>, initial: T): T {
  const version = useKeyhiveVersion();
  const [answer, setAnswer] = useState(initial);

  useEffect(() => {
    let isMounted = true;
    ask()
      .then((next) => {
        if (!isMounted) return;
        setAnswer((current) => (isSame(current, next) ? current : next));
      })
      .catch(console.error);
    return () => {
      isMounted = false;
    };
  }, [ask, version]);

  return answer;
}
