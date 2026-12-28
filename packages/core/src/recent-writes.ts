import type {
  AutomergeUrl,
  BinaryDocumentId,
  Repo,
} from "@automerge/automerge-repo";
import { stringifyAutomergeUrl } from "@automerge/automerge-repo";
import type { SedimentreeId } from "@automerge/automerge-repo/sedimentree";
import type {
  KeyhiveBackend,
  KeyhiveExtensions,
  LocalKeyhive,
} from "@automerge/automerge-repo-keyhive";
import type { StorageAdapter } from "@automerge/automerge-repo-subduction";
import { DocumentId, Power } from "@keyhive/keyhive/slim";
import { fromHex } from "./bytes.js";
import { idOf, toDocumentId } from "./ids.js";

const PREFIX = "zerno/recent-writes/";
/** How far behind the relay whoever adds a member can be */
const SETTLE_MS = 60_000;

interface RecentWrite {
  /** Who could read the document when it was written */
  readers: Promise<Set<string>>;
  timer?: ReturnType<typeof setTimeout>;
}

/**
 * UPSTREAM(newcomer-keys): what a device writes before it hears of a new member
 * is encrypted without them, and they can never open it. A later change in the
 * same document has the keys of all before it, so once someone new can read a
 * document that was written a moment ago, or offline, it gets an empty change.
 * Until: keyhive gives those keys to the new member itself.
 */
export class RecentWrites {
  private readonly local: LocalKeyhive;
  private readonly storage: StorageAdapter;
  private readonly writes = new Map<string /* Document, hex */, RecentWrite>();
  private isChecking = false;
  private isChanged = false;

  constructor(
    private readonly repo: Repo<KeyhiveExtensions>,
    backend: KeyhiveBackend,
  ) {
    this.local = backend.keyhive();
    this.storage = this.local.storage["adapter"];

    const store = backend.store.bind(backend);
    backend.store = (id, batch) => {
      this.note(id);
      return store(id, batch);
    };
    const deleteLocal = backend.deleteLocal.bind(backend);
    backend.deleteLocal = async (id: SedimentreeId) => {
      await this.forget(id);
      await deleteLocal(id);
    };
    this.local.onChange(() => this.check().catch(console.error));
    this.resume().catch(console.error);
  }

  /** Call it right after `addMember`, without awaiting that */
  shared(id: AutomergeUrl): void {
    this.note(idOf(toDocumentId(id)));
  }

  private note(id: string): void {
    const known = this.writes.get(id);
    if (known) {
      clearTimeout(known.timer);
      return;
    }
    // In the queue of keyhive it comes before the write is encrypted
    const readers = this.readers(id);
    this.writes.set(id, { readers });
    this.save(id, readers).catch(console.error);
    this.follow(id).catch(console.error);
  }

  private async resume(): Promise<void> {
    for (const [key, bytes] of await this.storage.loadPrefix(PREFIX)) {
      const id = key.slice(PREFIX.length);
      if (this.writes.has(id)) continue;
      const readers: string[] = JSON.parse(new TextDecoder().decode(bytes));
      this.writes.set(id, { readers: Promise.resolve(new Set(readers)) });
      this.follow(id).catch(console.error);
    }
    await this.check();
  }

  private async save(id: string, readers: Promise<Set<string>>): Promise<void> {
    const json = JSON.stringify([...(await readers)]);
    await this.storage.saveBatch([
      [PREFIX + id, new TextEncoder().encode(json)],
    ]);
  }

  private async forget(id: string): Promise<void> {
    clearTimeout(this.writes.get(id)?.timer);
    this.writes.delete(id);
    await this.storage.removeBatch([PREFIX + id]);
  }

  private async readers(id: string): Promise<Set<string>> {
    const members = await this.local.docMemberCapabilities(
      new DocumentId(fromHex(id)),
    );
    const readers = new Set<string>();
    for (const { who, can } of members) {
      if (can.atLeast(Power.read())) readers.add(idOf(who.id));
    }
    return readers;
  }

  /** Forgets the write some time after the relay has it */
  private async follow(id: string): Promise<void> {
    const document = await this.repo.find(urlOf(id));
    const onRemoteHeads = ({ heads }: { heads: string[] }) => {
      const write = this.writes.get(id);
      if (!write) {
        document.removeListener("remote-heads", onRemoteHeads);
        return;
      }
      if (heads.join() !== document.heads().join()) return;
      clearTimeout(write.timer);
      write.timer = setTimeout(() => {
        document.removeListener("remote-heads", onRemoteHeads);
        this.forget(id).catch(console.error);
      }, SETTLE_MS);
    };
    document.on("remote-heads", onRemoteHeads);
  }

  private async check(): Promise<void> {
    this.isChanged = true;
    if (this.isChecking) return;
    this.isChecking = true;
    try {
      while (this.isChanged) {
        this.isChanged = false;
        for (const [id, write] of this.writes) await this.open(id, write);
      }
    } finally {
      this.isChecking = false;
    }
  }

  /** Lets those read the document who could not when it was written */
  private async open(id: string, write: RecentWrite): Promise<void> {
    const before = await write.readers;
    const readers = await this.readers(id);
    // Removed from it: a change would wait for the power to come back
    if (!readers.has(idOf(this.local.id))) return;
    if ([...readers].every((reader) => before.has(reader))) return;
    write.readers = Promise.resolve(readers);
    const document = await this.repo.find<Record<string, unknown>>(urlOf(id));
    // Automerge skips a change that does nothing at all
    await document.change((d) => {
      d[""] = true;
      delete d[""];
    });
    await this.save(id, write.readers);
  }
}

function urlOf(id: string): AutomergeUrl {
  return stringifyAutomergeUrl({
    documentId: fromHex(id) as BinaryDocumentId,
  });
}
