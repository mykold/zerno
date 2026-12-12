import { useKeyhiveUpdates } from "@automerge/keyhive-react";
import { uint8ArrayToHex } from "@automerge/automerge-repo-keyhive";

import { useZerno } from "../ZernoProvider.js";
import { useAsyncEffect } from "./use-async-effect.js";

export function useDevices(account: string | undefined): string[] {
  const zerno = useZerno();
  const version = useKeyhiveUpdates(zerno.hive);

  return useAsyncEffect<string[]>(
    () => {
      if (!account) return undefined;
      return zerno.accounts
        .find(account)
        .then((found) => zerno.accounts.devices(found))
        .then((devices) =>
          devices.map((device) => uint8ArrayToHex(device.toBytes())),
        );
    },
    [],
    [account, zerno],
    version,
  );
}
