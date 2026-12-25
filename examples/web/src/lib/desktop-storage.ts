import { desktop, type DesktopEntry } from "@/lib/desktop"
import type { AppStorage } from "@/service"

/** Keeps everything in a file of the desktop app */
export class DesktopStorageAdapter implements AppStorage {
  async loadMany(keys: readonly string[]): Promise<(Uint8Array | undefined)[]> {
    const values = []
    for (const [, value] of await desktop.load([...keys])) values.push(value)
    return values
  }

  async loadPrefix(prefix: string): Promise<[string, Uint8Array][]> {
    return (await desktop.loadPrefix(prefix)) as [string, Uint8Array][]
  }

  async list(prefix: string): Promise<string[]> {
    return await desktop.list(prefix)
  }

  async saveBatch(entries: readonly [string, Uint8Array][]): Promise<void> {
    if (entries.length > 0) await desktop.save(entries)
  }

  async compareAndSwap(
    key: string,
    expected: Uint8Array | null,
    replacement: Uint8Array | null
  ): Promise<boolean> {
    return await desktop.swap(
      [key, expected ?? undefined],
      [key, replacement ?? undefined]
    )
  }

  async removeBatch(keys: readonly string[]): Promise<void> {
    const entries: DesktopEntry[] = []
    for (const key of keys) entries.push([key, undefined])
    if (entries.length > 0) await desktop.save(entries)
  }

  async removeRange(prefix: string): Promise<void> {
    await desktop.removePrefix(prefix)
  }
}
