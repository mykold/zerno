import { sedimentreeId } from "@automerge/automerge-repo/sedimentree";
import type { KeyhiveBackend } from "@automerge/automerge-repo-keyhive";
import { fromHex, toHex } from "./bytes.js";
import { idOf, isSignalAddress } from "./ids.js";
import { Presence, type PresenceOptions } from "./presence.js";

export interface Signal {
  sender: string /* Device id, verified by the relay connection */;
  bytes: Uint8Array;
}

export interface SignalChannel {
  /** Best effort: lost while offline or when nobody listens */
  send(bytes: Uint8Array): Promise<void>;
  /** Once what was sent before is out */
  close(): Promise<void>;
}

const IV_LENGTH = 12;

class SignalCipher {
  private readonly key: Promise<CryptoKey>;

  constructor(key: string) {
    this.key = crypto.subtle.importKey(
      "raw",
      new Uint8Array(fromHex(key)),
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    );
  }

  async encrypt(bytes: Uint8Array): Promise<Uint8Array> {
    const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      await this.key,
      new Uint8Array(bytes),
    );
    const message = new Uint8Array(IV_LENGTH + encrypted.byteLength);
    message.set(iv);
    message.set(new Uint8Array(encrypted), IV_LENGTH);
    return message;
  }

  /** `undefined` when it was encrypted with another key */
  async decrypt(message: Uint8Array): Promise<Uint8Array | undefined> {
    try {
      const decrypted = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: new Uint8Array(message.subarray(0, IV_LENGTH)) },
        await this.key,
        new Uint8Array(message.subarray(IV_LENGTH)),
      );
      return new Uint8Array(decrypted);
    } catch {
      return undefined;
    }
  }
}

/**
 * Short messages that are never stored. Anyone who knows the address hears
 * them, and the relay reads them unless there is a key, so keep both in a
 * document and replace them once someone should stop hearing.
 *
 * @example
 * ```ts
 * // Keep both in a document that the group can read
 * const address = zerno.signals.address();
 * const key = zerno.signals.key();
 *
 * const typing = zerno.signals.presence<true>({
 *   key,
 *   repeatMs: 3000,
 *   read: (value) => value === true || undefined,
 *   onChange: (states) => console.log("Typing:", [...states.keys()]),
 * });
 * typing.join(address);
 * typing.share(true);
 * ```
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

  /** A random key to encrypt signals with */
  key(): string {
    return toHex(crypto.getRandomValues(new Uint8Array(32)));
  }

  /**
   * Calls `onSignal` for everyone else's signals until the channel is closed.
   * With a `key` only those who have it can read them.
   */
  open(
    address: string,
    onSignal?: (signal: Signal) => void,
    key?: string,
  ): SignalChannel {
    const cipher = key === undefined ? undefined : new SignalCipher(key);
    const session = this.backend.open(sedimentreeId(address));
    const me = idOf(this.backend.keyhive().id);

    const listen = async () => {
      for await (const event of session.events) {
        if (event.type !== "extension" || event.kind !== "ephemeral") continue;
        const { sender, bytes } = event.payload;
        if (sender === me || !onSignal) continue;
        const read = cipher ? await cipher.decrypt(bytes) : bytes;
        if (read) onSignal({ sender, bytes: read });
      }
    };
    listen().catch(console.error);

    let last = Promise.resolve();
    const publish = async (bytes: Uint8Array) => {
      const message = cipher ? await cipher.encrypt(bytes) : bytes;
      await session.publishEphemeral(message);
    };

    return {
      send: (bytes) => {
        const sent = publish(bytes);
        last = sent.catch(() => {});
        return sent;
      },
      close: async () => {
        await last;
        await session.close();
      },
    };
  }

  /**
   * Who is here and what they are doing: online, typing, a caret. It repeats
   * what you share, answers whoever comes and forgets who fell silent.
   */
  presence<State>(options: PresenceOptions<State>): Presence<State> {
    return new Presence(this, options);
  }
}
