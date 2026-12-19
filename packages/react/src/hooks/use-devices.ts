import { toHex } from "zerno-core";

import { useZerno } from "../zerno-provider.js";
import { useAsyncEffect } from "./use-async-effect.js";
import { useKeyhiveVersion } from "./use-keyhive-version.js";

export function useDevices(account: string | undefined): string[] {
  const zerno = useZerno();
  const version = useKeyhiveVersion();

  return useAsyncEffect<string[]>(
    () => {
      if (!account) return undefined;
      return zerno.accounts
        .find(account)
        .then((found) => zerno.accounts.devices(found))
        .then((devices) =>
          devices.map((device) => toHex(device.toBytes())),
        );
    },
    [],
    [account, zerno],
    version,
  );
}
