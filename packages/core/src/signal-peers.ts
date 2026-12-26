/**
 * Who signalled lately and what they said. A peer that stays silent for
 * `goneMs` is forgotten, so it has to repeat its signal more often than that.
 */
export class SignalPeers<State> {
  private readonly states = new Map<string /* Device id */, State>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly goneMs: number,
    private readonly onChange: (states: Map<string, State>) => void,
  ) {}

  /** How many peers are here */
  get size(): number {
    return this.states.size;
  }

  /** Notes what the peer said, returns true if it was not here before */
  hear(peer: string, state: State): boolean {
    const isNew = !this.states.has(peer);
    clearTimeout(this.timers.get(peer));
    this.timers.set(
      peer,
      setTimeout(() => this.leave(peer), this.goneMs),
    );
    if (isNew || this.states.get(peer) !== state) {
      this.states.set(peer, state);
      this.onChange(new Map(this.states));
    }
    return isNew;
  }

  /** Forgets the peer at once */
  leave(peer: string): void {
    clearTimeout(this.timers.get(peer));
    this.timers.delete(peer);
    if (this.states.delete(peer)) this.onChange(new Map(this.states));
  }

  /** Forgets everyone, for when the channel closes */
  clear(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    if (this.states.size === 0) return;
    this.states.clear();
    this.onChange(new Map());
  }
}
