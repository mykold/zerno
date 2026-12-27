import { useZerno } from "../zerno-provider.js";
import { useAsyncEffect } from "./use-async-effect.js";
import { useKeyhiveVersion } from "./use-keyhive-version.js";

const NONE: string[] = [];

/**
 * The devices of an account, also after one is linked or removed. Empty while
 * they load.
 *
 * @example
 * ```tsx
 * const devices = useDevices(account);
 * return <p>{devices.length} devices</p>;
 * ```
 */
export function useDevices(account: string | undefined): string[] {
  const zerno = useZerno();
  const version = useKeyhiveVersion();

  return useAsyncEffect<string[]>(
    () => (account ? zerno.accounts.devices(account) : undefined),
    NONE,
    [account, zerno],
    version,
  );
}
