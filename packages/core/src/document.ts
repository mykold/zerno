import type {
  AbortOptions,
  AutomergeUrl,
  DocHandle,
  Repo,
} from "@automerge/automerge-repo";
import { parseAutomergeUrl } from "@automerge/automerge-repo";
import { sedimentreeId } from "@automerge/automerge-repo/sedimentree";
import type {
  KeyhiveBackend,
  KeyhiveExtensions,
} from "@automerge/automerge-repo-keyhive";
import type { Power } from "@keyhive/keyhive/slim";
import type { GroupService } from "./groups.js";
import {
  VersionedDocuments,
  type Versioned,
  type VersionedOptions,
} from "./versions.js";

/** Upper bound for .find(...) when the caller provides no signal. */
const DEFAULT_FIND_TIMEOUT_MS = 120_000;

/** The group a new document is shared with, and what its members may do */
export interface SharedWith {
  group: string;
  power: Power;
}

/**
 * Documents that sync between devices. `create`, `change` and `delete` resolve
 * once the change is stored on this device; the relay gets it later.
 *
 * @example
 * ```ts
 * const trip = await zerno.documents.create<Trip>({ title: "Alps", places: [] });
 * await trip.change((d) => d.places.push("Zermatt"));
 *
 * const same = await zerno.documents.find<Trip>(trip.url);
 * console.log(same.fullDoc().places); // ["Zermatt"]
 * ```
 */
export class DocumentService {
  constructor(
    private readonly repo: Repo<KeyhiveExtensions>,
    private readonly groups: GroupService,
    private readonly backend: KeyhiveBackend,
  ) {}

  /**
   * Creates a document that only this device can open, or the members of a
   * group too. Values read from other documents can be used as they are.
   */
  async create<T>(
    initialValue: T,
    sharedWith?: SharedWith,
  ): Promise<DocHandle<T, KeyhiveExtensions>> {
    const document = await this.repo.create<T>(initialValue);
    if (sharedWith) {
      await this.groups.addDocument({ ...sharedWith, id: document.url });
    }
    return document;
  }

  /** The document if it is open and readable now. Never waits for the relay */
  get<T>(id: AutomergeUrl): DocHandle<T, KeyhiveExtensions> | undefined {
    const state = this.repo.query<T>(id).state();
    return state.status === "ready" ? state.handle : undefined;
  }

  /**
   * Whether the document came to this device without the keys that open it. It
   * counts as loading meanwhile. For a moment also while it is being decrypted.
   */
  isLocked(id: AutomergeUrl): boolean {
    if (this.get(id)) return false;
    const { binaryDocumentId } = parseAutomergeUrl(id);
    return this.backend.pendingCount(sedimentreeId(binaryDocumentId)) > 0;
  }

  /**
   * Opens a document, waiting while it is unavailable: one that someone shared
   * becomes readable only once its keys arrive. Gives up after two minutes
   * unless there is a `signal`.
   */
  async find<T>(
    id: AutomergeUrl,
    options?: AbortOptions,
  ): Promise<DocHandle<T, KeyhiveExtensions>> {
    const signal =
      options?.signal ?? AbortSignal.timeout(DEFAULT_FIND_TIMEOUT_MS);
    const handle = await this.settled<T>(id, signal, false);
    return handle!;
  }

  /**
   * Opens a document, `undefined` if it is unavailable: neither this device nor
   * the relay has it, or its keys have not arrived. Does not wait for them.
   */
  async lookUp<T>(
    id: AutomergeUrl,
    options?: AbortOptions,
  ): Promise<DocHandle<T, KeyhiveExtensions> | undefined> {
    const signal =
      options?.signal ?? AbortSignal.timeout(DEFAULT_FIND_TIMEOUT_MS);
    return await this.settled<T>(id, signal, true);
  }

  private async settled<T>(
    id: AutomergeUrl,
    signal: AbortSignal,
    endsUnavailable: boolean,
  ): Promise<DocHandle<T, KeyhiveExtensions> | undefined> {
    signal.throwIfAborted();

    return await new Promise((resolve, reject) => {
      let unsubscribe = () => {};
      const settle = () => {
        signal.removeEventListener("abort", abort);
        queueMicrotask(() => unsubscribe());
      };
      const abort = () => {
        settle();
        reject(signal.reason);
      };
      signal.addEventListener("abort", abort);

      unsubscribe = this.repo.query<T>(id).subscribe((state) => {
        if (state.status === "ready") {
          settle();
          resolve(state.handle);
        } else if (state.status === "failed") {
          settle();
          reject(state.error);
        } else if (state.status === "deleted") {
          settle();
          reject(new Error(`Document ${id} was deleted`));
        } else if (state.status === "unavailable" && endsUnavailable) {
          settle();
          resolve(undefined);
        }
      });
    });
  }

  /**
   * Resolves once a relay has all that this device knows of the document. It
   * goes by what the relay says from now on, so call it right after `change`,
   * before awaiting that. Without a connection it waits for one.
   */
  delivered<T>(
    document: DocHandle<T, KeyhiveExtensions>,
    options?: AbortOptions,
  ): Promise<void> {
    const signal = options?.signal;
    return new Promise((resolve, reject) => {
      const stop = () => {
        document.removeListener("remote-heads", onRemoteHeads);
        signal?.removeEventListener("abort", abort);
      };
      const abort = () => {
        stop();
        reject(signal!.reason);
      };
      const onRemoteHeads = ({ heads }: { heads: string[] }) => {
        if (heads.join() !== document.heads().join()) return;
        stop();
        resolve();
      };
      if (signal?.aborted) return abort();
      signal?.addEventListener("abort", abort);
      document.on("remote-heads", onRemoteHeads);
    });
  }

  /** Deletes the document */
  async delete(id: AutomergeUrl): Promise<void> {
    await this.repo.delete(id);
  }

  /** Documents of one type whose format changes over time */
  versioned<T extends Versioned>(
    options: VersionedOptions<T>,
  ): VersionedDocuments<T> {
    return new VersionedDocuments(this, options);
  }
}
