import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StorageAdapter } from "@automerge/automerge-repo-subduction";

/**
 * A subduction `StorageAdapter` that keeps each key in its own file. Keys are
 * ASCII, so a key is its file name with `/` and other unsafe characters
 * percent-encoded. Each write goes through a temporary file and a rename, but
 * a batch is not atomic across keys: a crash can leave part of it.
 */
export class NodeFSStorageAdapter implements StorageAdapter {
  private readonly ready: Promise<string | undefined>;
  private lastSave: Promise<void> = Promise.resolve();

  constructor(private readonly directory: string) {
    this.ready = mkdir(directory, { recursive: true });
  }

  async loadMany(keys: readonly string[]): Promise<(Uint8Array | undefined)[]> {
    await this.ready;
    return await Promise.all(keys.map((key) => this.read(key)));
  }

  async loadPrefix(prefix: string): Promise<[string, Uint8Array][]> {
    const entries: [string, Uint8Array][] = [];
    for (const key of await this.list(prefix)) {
      const data = await this.read(key);
      if (data) entries.push([key, data]);
    }
    return entries;
  }

  async list(prefix: string): Promise<string[]> {
    await this.ready;
    const keys: string[] = [];
    for (const name of await readdir(this.directory)) {
      if (name.endsWith(".tmp")) continue;
      const key = decodeURIComponent(name);
      if (key.startsWith(prefix)) keys.push(key);
    }
    return keys.sort();
  }

  // One batch at a time: two saves of a key would share its temporary file
  saveBatch(entries: readonly [string, Uint8Array][]): Promise<void> {
    const save = this.lastSave.then(() => this.save(entries));
    this.lastSave = save.catch(() => {});
    return save;
  }

  private async save(entries: readonly [string, Uint8Array][]): Promise<void> {
    await this.ready;
    await Promise.all(
      entries.map(async ([key, data]) => {
        const file = this.file(key);
        await writeFile(`${file}.tmp`, data);
        await rename(`${file}.tmp`, file);
      }),
    );
  }

  async removeBatch(keys: readonly string[]): Promise<void> {
    await this.ready;
    await Promise.all(keys.map((key) => rm(this.file(key), { force: true })));
  }

  async removeRange(prefix: string): Promise<void> {
    await this.removeBatch(await this.list(prefix));
  }

  private file(key: string): string {
    return path.join(
      this.directory,
      encodeURIComponent(key).replaceAll("*", "%2A"),
    );
  }

  private async read(key: string): Promise<Uint8Array | undefined> {
    try {
      return new Uint8Array(await readFile(this.file(key)));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
  }
}
