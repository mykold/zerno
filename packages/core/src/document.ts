import type {
  AbortOptions,
  AutomergeUrl,
  DocHandle,
  Repo,
} from "@automerge/automerge-repo";
import type { KeyhiveExtensions } from "@automerge/automerge-repo-keyhive";
import {
  VersionedDocuments,
  type Versioned,
  type VersionedOptions,
} from "./versions.js";

/** Upper bound for .find(...) when the caller provides no signal. */
const DEFAULT_FIND_TIMEOUT_MS = 120_000;

export class DocumentService {
  constructor(private readonly repo: Repo<KeyhiveExtensions>) {}

  async create<T>(initialValue: T): Promise<DocHandle<T, KeyhiveExtensions>> {
    return await this.repo.create<T>(initialValue);
  }

  /**
   * Finds a document, waiting while it is unavailable: a document shared with
   * us becomes readable only once its keys arrive.
   */
  async find<T>(
    id: AutomergeUrl,
    options?: AbortOptions,
  ): Promise<DocHandle<T, KeyhiveExtensions>> {
    const signal =
      options?.signal ?? AbortSignal.timeout(DEFAULT_FIND_TIMEOUT_MS);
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
        }
      });
    });
  }

  async delete(id: AutomergeUrl) {
    await this.repo.delete(id);
  }

  /** Documents of a type whose format changes over time */
  versioned<T extends Versioned>(
    options: VersionedOptions<T>,
  ): VersionedDocuments<T> {
    return new VersionedDocuments(this, options);
  }
}
