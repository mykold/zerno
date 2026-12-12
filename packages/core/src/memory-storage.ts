import type { StorageAdapter } from "@automerge/automerge-repo-subduction";

/** A subduction `StorageAdapter` that keeps everything in memory */
export class MemoryStorageAdapter implements StorageAdapter {
  private readonly data = new Map<string, Uint8Array>();

  async loadMany(keys: readonly string[]): Promise<(Uint8Array | undefined)[]> {
    return keys.map((key) => this.data.get(key));
  }

  async loadPrefix(prefix: string): Promise<[string, Uint8Array][]> {
    const entries: [string, Uint8Array][] = [];
    for (const key of await this.list(prefix)) {
      entries.push([key, this.data.get(key)!]);
    }
    return entries;
  }

  async list(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    for (const key of this.data.keys()) {
      if (key.startsWith(prefix)) keys.push(key);
    }
    return keys.sort();
  }

  async saveBatch(entries: readonly [string, Uint8Array][]): Promise<void> {
    for (const [key, data] of entries) this.data.set(key, data);
  }

  async removeBatch(keys: readonly string[]): Promise<void> {
    for (const key of keys) this.data.delete(key);
  }

  async removeRange(prefix: string): Promise<void> {
    for (const key of await this.list(prefix)) this.data.delete(key);
  }
}
