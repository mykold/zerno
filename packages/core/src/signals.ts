import { sedimentreeId } from "@automerge/automerge-repo/sedimentree";
import type { KeyhiveBackend } from "@automerge/automerge-repo-keyhive";
import { DocumentId } from "@keyhive/keyhive/slim";
import { fromHex, toHex } from "./bytes.js";

export interface Signal {
  sender: string /* Identity, verified by the relay connection */;
  bytes: Uint8Array;
}

export interface SignalChannel {
  /** Best effort: lost while offline or when nobody listens */
  send(bytes: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

/**
 * Keyhive takes an address for a document id, which is a public key: only some
 * of the 32-byte values are one, and opening another breaks its sync. Check an
 * address that someone else wrote.
 */
export function isSignalAddress(value: unknown): value is string {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) return false;
  try {
    new DocumentId(fromHex(value)).free();
    return true;
  } catch {
    return false;
  }
}

/**
 * Short messages that are never stored. They are not encrypted, and anyone who
 * knows the address hears them, so keep it in a document and replace it once
 * someone should stop hearing.
 */
export class SignalService {
  constructor(private readonly backend: KeyhiveBackend) {}

  /** A random address, no document has it */
  address(): string {
    for (;;) {
      const address = toHex(crypto.getRandomValues(new Uint8Array(32)));
      if (isSignalAddress(address)) return address;
    }
  }

  /** Calls `onSignal` for everyone else's signals until the channel is closed */
  open(address: string, onSignal?: (signal: Signal) => void): SignalChannel {
    const session = this.backend.open(sedimentreeId(address));
    const me = toHex(this.backend.keyhive().id.toBytes());

    const listen = async () => {
      for await (const event of session.events) {
        if (event.type !== "extension" || event.kind !== "ephemeral") continue;
        const { sender, bytes } = event.payload;
        if (sender !== me) onSignal?.({ sender, bytes });
      }
    };
    listen().catch(console.error);

    return {
      send: (bytes) => session.publishEphemeral(bytes),
      close: () => session.close(),
    };
  }
}
