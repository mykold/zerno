import { isSignalAddress } from "./ids.js";
import type { SignalChannel, SignalService } from "./signals.js";

/** Whoever misses this many signals in a row is gone */
const MISSED = 3;
/** Typing feels immediate, and a fast typist does not flood the relay */
const SHARE_MS = 50;
/** In a bigger crowd everyone would answer everyone, the next signal is enough */
const MAX_ANSWERED = 20;

const GONE = Uint8Array.of(0);
const TRUE = Uint8Array.of(1);

function encode(json: string): Uint8Array {
  return json === "true" ? TRUE : new TextEncoder().encode(json);
}

function decode(bytes: Uint8Array): string {
  return bytes[0] === TRUE[0] ? "true" : new TextDecoder().decode(bytes);
}

export interface PresenceOptions<State> {
  /** Encrypts what is shared, for those who have it too */
  key?: string;
  /** How often it is said again. Whoever is silent three times as long is gone */
  repeatMs: number;
  /** Checks what another device sent, `undefined` if it is not a state */
  read: (value: unknown) => State | undefined;
  /** Gets everyone who is here now, by the id of their device */
  onChange: (states: Map<string, State>) => void;
}

interface Peer<State> {
  json: string;
  state: State;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Who is here and what they are doing, never stored. A device that shares
 * nothing hears the others and sends nothing.
 */
export class Presence<State> {
  private readonly channels = new Map<string /* Address */, SignalChannel>();
  private readonly peers = new Map<string /* Device id */, Peer<State>>();
  private address?: string;
  private mine?: string; /* JSON */
  private said?: string;
  private repeating?: ReturnType<typeof setInterval>;
  private sharing?: ReturnType<typeof setTimeout>;
  private answering?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly signals: SignalService,
    private readonly options: PresenceOptions<State>,
  ) {}

  /**
   * Shares at `address` and hears whoever is there or at one of `others`. What
   * is not an address is left out, so they can come from someone else.
   */
  join(address: string | undefined, others: string[] = []): void {
    const addresses = new Set([address, ...others].filter(isSignalAddress));
    const isMoved = address !== this.address;
    if (isMoved && this.mine !== undefined) this.send(GONE);
    this.address = address;

    for (const [old, channel] of this.channels) {
      if (addresses.has(old)) continue;
      this.channels.delete(old);
      channel.close().catch(console.warn);
    }
    for (const next of addresses) {
      if (this.channels.has(next)) continue;
      const channel = this.signals.open(
        next,
        ({ sender, bytes }) => {
          if (this.channels.has(next)) this.hear(sender, bytes);
        },
        this.options.key,
      );
      this.channels.set(next, channel);
    }
    if (isMoved && this.mine !== undefined) this.say();
  }

  /**
   * Tells the others what this device does and repeats it, `undefined` once it
   * is gone. Of many changes in a row only the newest is sent, unless one
   * `isUrgent`.
   */
  share(state: State | undefined, isUrgent = false): void {
    const mine = state === undefined ? undefined : JSON.stringify(state);
    if (mine === this.mine) return;
    this.mine = mine;
    if (mine === undefined) {
      this.stop();
      this.send(GONE);
      return;
    }
    this.repeating ??= setInterval(() => this.say(), this.options.repeatMs);
    if (this.sharing && !isUrgent) return;
    this.sayAndWait();
  }

  /** Tells the others that this device is gone and stops hearing them */
  close(): void {
    this.share(undefined);
    this.join(undefined);
    if (this.peers.size === 0) return;
    for (const { timer } of this.peers.values()) clearTimeout(timer);
    this.peers.clear();
    this.changed();
  }

  private stop() {
    clearInterval(this.repeating);
    clearTimeout(this.sharing);
    clearTimeout(this.answering);
    this.repeating = undefined;
    this.sharing = undefined;
    this.answering = undefined;
  }

  private sayAndWait() {
    clearTimeout(this.sharing);
    this.say();
    this.sharing = setTimeout(() => {
      this.sharing = undefined;
      if (this.mine !== this.said) this.sayAndWait();
    }, SHARE_MS);
  }

  private say() {
    this.said = this.mine;
    this.send(encode(this.mine!));
  }

  private send(bytes: Uint8Array) {
    if (this.address === undefined) return;
    this.channels.get(this.address)?.send(bytes).catch(console.warn);
  }

  private hear(device: string, bytes: Uint8Array) {
    const json = decode(bytes);
    const state = this.read(json);
    if (state === undefined) {
      this.forget(device);
      return;
    }

    const known = this.peers.get(device);
    clearTimeout(known?.timer);
    const goneMs = this.options.repeatMs * MISSED;
    const timer = setTimeout(() => this.forget(device), goneMs);
    if (known?.json === json) {
      known.timer = timer;
      return;
    }
    this.peers.set(device, { json, state, timer });
    this.changed();
    if (!known) this.answer();
  }

  private read(json: string): State | undefined {
    try {
      return this.options.read(JSON.parse(json));
    } catch {
      return undefined;
    }
  }

  /** Someone new has not heard this device yet */
  private answer() {
    if (this.mine === undefined || this.answering) return;
    if (this.peers.size > MAX_ANSWERED) return;
    // Not everyone at the same moment
    const wait = Math.random() * SHARE_MS * this.peers.size;
    this.answering = setTimeout(() => {
      this.answering = undefined;
      this.say();
    }, wait);
  }

  private forget(device: string) {
    clearTimeout(this.peers.get(device)?.timer);
    if (this.peers.delete(device)) this.changed();
  }

  private changed() {
    const states = new Map<string, State>();
    for (const [device, { state }] of this.peers) states.set(device, state);
    this.options.onChange(states);
  }
}
