import { join } from "node:path";

const ZERNO_DIR = process.env.ZERNO_DIR ?? ".zerno";

export const CONFIG = {
  ZERNO: {
    DIR: ZERNO_DIR,

    STORAGE: join(ZERNO_DIR, "storage"),

    WORKSPACE_URL: join(ZERNO_DIR, "workspace-url"),
  },

  // The relay's websocket endpoint and verifying key (base64, from its server.key)
  RELAY: {
    URL: process.env.RELAY_URL ?? "wss://subduction.mykold.xyz",
    KEY:
      process.env.RELAY_KEY ?? "9oSVb+XUi65JmXgrTZuxiD1YTf/VLOUgFpxKWNgt5mI=",
  },
} as const;
