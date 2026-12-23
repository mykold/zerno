import { useZerno } from "../zerno-provider.js";
import { useAsyncEffect } from "./use-async-effect.js";
import { useKeyhiveVersion } from "./use-keyhive-version.js";

const NONE: string[] = [];

/** The devices of an account */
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
