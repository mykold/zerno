import type {
  AbortOptions,
  AutomergeUrl,
  DocHandle,
} from "@automerge/automerge-repo";
import type { KeyhiveExtensions } from "@automerge/automerge-repo-keyhive";
import type { DocumentService, SharedWith } from "./document.js";

/**
 * A document with a version, for itself and everything it points to. Its parts
 * have none, so they never disagree about it.
 */
export interface Versioned {
  version?: number /* 1 when missing */;
  next?: AutomergeUrl /* The document that replaced this one */;
}

type Handle<T> = DocHandle<T, KeyhiveExtensions>;

export type Migration<T> =
  /**
   * Adds or removes fields: prepares what is new and returns the change. It is
   * saved together with the version, or not at all.
   */
  | { edit: (document: Handle<T>) => Promise<(d: T) => void> }
  /**
   * Gives other powers or another shape: creates the document that takes its
   * place. Nobody sees it until it is complete and the old one points to it.
   */
  | { replace: (document: Handle<T>) => Promise<Handle<T>> };

/**
 * - `current`: made for this version of the app
 * - `old`: waits to be migrated
 * - `replaced`: another document took its place, nobody should write this one
 * - `newer`: made by a newer version of the app
 */
export type DocumentStatus = "current" | "old" | "replaced" | "newer";

export interface VersionedOptions<T> {
  /** The version this build of the app reads and creates */
  version: number;
  /**
   * By the version each one leads to. Once nobody has older data, delete the
   * oldest ones; `version` stays.
   */
  migrations: Record<number, Migration<T>>;
  /**
   * Whether `next` may take the place of `document`. Needed for `replace`:
   * everyone who can edit a document can point it anywhere.
   */
  canReplace?: (document: Handle<T>, next: Handle<T>) => Promise<boolean>;
}

/**
 * Documents of one type whose format changes over time.
 *
 * @example
 * ```ts
 * const tasks = zerno.documents.versioned<Task>({
 *   version: 2,
 *   migrations: {
 *     2: { edit: async () => (d) => (d.tags = []) },
 *   },
 * });
 *
 * const task = await tasks.migrate(await tasks.find(url));
 * ```
 */
export class VersionedDocuments<T extends Versioned> {
  constructor(
    private readonly documents: DocumentService,
    private readonly options: VersionedOptions<T>,
  ) {}

  /** Creates a document of the current version */
  async create(initialValue: T, sharedWith?: SharedWith): Promise<Handle<T>> {
    const { version } = this.options;
    return await this.documents.create<T>(
      { ...initialValue, version },
      sharedWith,
    );
  }

  /** The document in use now, also when `url` is of one it replaced */
  async find(url: AutomergeUrl, options?: AbortOptions): Promise<Handle<T>> {
    const document = await this.documents.find<T>(url, options);
    return await this.follow(document, options);
  }

  /** What this build of the app can do with the document */
  status(doc: T): DocumentStatus {
    const version = doc.version ?? 1;
    if (version > this.options.version) return "newer";
    if (doc.next) return "replaced";
    return version < this.options.version ? "old" : "current";
  }

  /**
   * Brings the document to the current version and returns the one in use now.
   * Safe to stop anywhere and to run on several devices at once: they end up
   * at the same document.
   */
  async migrate(document: Handle<T>): Promise<Handle<T>> {
    let current = await this.follow(document);
    while (true) {
      const version = current.fullDoc().version ?? 1;
      if (version >= this.options.version) return current;
      current = await this.migrateTo(version + 1, current);
    }
  }

  private async migrateTo(
    version: number,
    document: Handle<T>,
  ): Promise<Handle<T>> {
    const migration = this.options.migrations[version];
    if (!migration) {
      throw new Error(`There is no migration to version ${version}`);
    }

    if ("edit" in migration) {
      const edit = await migration.edit(document);
      await document.change((d: T) => {
        // Another device was faster
        if ((d.version ?? 1) >= version) return;
        edit(d);
        d.version = version;
      });
      return document;
    }

    const next = await migration.replace(document);
    // Another device was faster, unless what is there cannot be trusted
    const other = await this.follow(document);
    if (other !== document) return other;

    await document.change((d: T) => {
      d.next = next.url;
    });
    const replaced = await this.follow(document);
    if (replaced === document) {
      throw new Error(`Document ${document.url} cannot be replaced`);
    }
    return replaced;
  }

  private async follow(
    document: Handle<T>,
    options?: AbortOptions,
  ): Promise<Handle<T>> {
    const seen = new Set([document.url]);
    let current = document;
    while (true) {
      const url = current.fullDoc().next;
      if (!url || seen.has(url)) return current;
      seen.add(url);
      const next = await this.documents.find<T>(url, options);
      if (!(await this.options.canReplace?.(current, next))) return current;
      current = next;
    }
  }
}
