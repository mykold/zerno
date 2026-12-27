import { useEffect, useState } from "react";

import { useZerno } from "../zerno-provider.js";

/**
 * A number that changes whenever accounts, groups or powers change, here or
 * elsewhere. `useKeyhive` is this together with a question.
 *
 * @example
 * ```tsx
 * const version = useKeyhiveVersion();
 * useEffect(() => {
 *   console.log("Someone joined, left or got another power");
 * }, [version]);
 * ```
 */
export function useKeyhiveVersion(): number {
  const zerno = useZerno();
  const [version, setVersion] = useState(0);
  useEffect(
    () => zerno.onKeyhiveChange(() => setVersion((v) => v + 1)),
    [zerno],
  );
  return version;
}
