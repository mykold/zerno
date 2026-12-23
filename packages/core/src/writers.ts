import type { SedimentreeId } from "@automerge/automerge-repo/sedimentree";
import type {
  KeyhiveBackendOptions,
  LocalKeyhive,
} from "@automerge/automerge-repo-keyhive";
import { DocumentId, Power } from "@keyhive/keyhive/slim";
import { fromHex } from "./bytes.js";
import { delegations, holdersOf } from "./delegations.js";
import { toIdentifier } from "./ids.js";

type CreatePolicy = NonNullable<KeyhiveBackendOptions["policy"]>;
type Policy = ReturnType<CreatePolicy>;
type SubductionBackend = Parameters<CreatePolicy>[0];

/**
 * Refuses changes of whoever has no power to edit the document. Every record
 * is signed by the device that wrote it, but neither the relay nor the
 * backend looks at its power.
 */
export class Writers implements Policy {
  private readonly allowed = new Map<string, boolean>();
  /** Authors by document: a change can arrive before the power of its author */
  private readonly refused = new Map<string, Set<string>>();
  private local?: LocalKeyhive;

  constructor(private readonly backend: SubductionBackend) {}

  /** The keyhive is ready only after the backend that asks for the policy */
  start(local: LocalKeyhive): void {
    this.local = local;
    local.onChange(() => {
      this.allowed.clear();
      this.retryRefused().catch(console.error);
    });
  }

  private async retryRefused(): Promise<void> {
    for (const [document, authors] of this.refused) {
      for (const author of authors) {
        if (!(await this.isWriter(author, document))) continue;
        this.refused.delete(document);
        await this.backend.syncDocument(document as SedimentreeId);
        break;
      }
    }
  }

  async authorizeConnect(): Promise<void> {}

  async authorizeFetch(): Promise<void> {}

  async filterAuthorizedFetch(_peer: string, ids: string[]): Promise<string[]> {
    return ids;
  }

  async authorizePut(
    _sender: string,
    author: string,
    document: string,
  ): Promise<void> {
    if (await this.isWriter(author, document)) return;
    const authors = this.refused.get(document) ?? new Set();
    this.refused.set(document, authors.add(author));
    throw new Error("The author has no power to edit");
  }

  private async isWriter(author: string, document: string): Promise<boolean> {
    const key = `${author}:${document}`;
    const known = this.allowed.get(key);
    if (known !== undefined) return known;

    const before = this.local!.changeCounter;
    const isAllowed =
      (await this.canEdit(author, document)) ||
      (await this.couldEdit(author, document));
    // Powers that came in the meantime may say otherwise
    if (this.local!.changeCounter !== before) {
      return await this.isWriter(author, document);
    }
    this.allowed.set(key, isAllowed);
    return isAllowed;
  }

  private async canEdit(author: string, document: string): Promise<boolean> {
    const power = await this.local!.accessForDoc(
      toIdentifier(author),
      new DocumentId(fromHex(document)),
    );
    return power?.atLeast(Power.edit()) ?? false;
  }

  /**
   * Whether the author was ever given the power, directly or through groups.
   * Later changes build on those of former members, so without them a
   * document does not open for whoever joins after they left.
   */
  private async couldEdit(author: string, document: string): Promise<boolean> {
    const id = new DocumentId(fromHex(document));
    const isKnown = await this.local!.queue.run(() =>
      this.local!.keyhive().hasDocument(id),
    );
    if (!isKnown) return false;
    const found = await delegations(this.local!, id.toIdentifier());
    return holdersOf(document, Power.edit(), found).has(author);
  }
}
