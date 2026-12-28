import type { Repo } from "@automerge/automerge-repo";
import type {
  KeyhiveBackend,
  KeyhiveExtensions,
} from "@automerge/automerge-repo-keyhive";

import { DocumentService } from "./document.js";
import { PowerService } from "./power.js";
import { IdentityService } from "./identity.js";
import { GroupService } from "./groups.js";
import { AccountService } from "./accounts.js";
import { InviteService } from "./invites.js";
import { SignalService } from "./signals.js";
import { RecentWrites } from "./recent-writes.js";

export interface ZernoOptions {
  repo: Repo<KeyhiveExtensions>;
  backend: KeyhiveBackend;
}

export class Zerno {
  /** @internal */
  public readonly repo: Repo<KeyhiveExtensions>;
  /** @internal */
  public readonly backend: KeyhiveBackend;

  public readonly documents: DocumentService;
  public readonly power: PowerService;
  public readonly identity: IdentityService;
  public readonly groups: GroupService;
  public readonly accounts: AccountService;
  public readonly invites: InviteService;
  public readonly signals: SignalService;

  constructor({ repo, backend }: ZernoOptions) {
    this.repo = repo;
    this.backend = backend;
    const local = backend.keyhive();
    const recentWrites = new RecentWrites(repo, backend);
    this.identity = new IdentityService(local);
    this.accounts = new AccountService(local, this.identity);
    this.groups = new GroupService(local, recentWrites);
    this.documents = new DocumentService(repo, this.groups, backend);
    this.power = new PowerService(local, recentWrites);
    this.invites = new InviteService(local, this.accounts);
    this.signals = new SignalService(backend);
  }

  /** Calls `listener` whenever accounts, groups or powers change, here or elsewhere */
  onKeyhiveChange(listener: () => void): () => void {
    return this.backend.keyhive().onChange(listener);
  }

  /**
   * Folds the keyhive events stored since the start into its archive. The next
   * start does it otherwise, several times slower.
   */
  async compact(): Promise<void> {
    const local = this.backend.keyhive();
    await local.queue.run(() => local.storage.ingestEvents(local.keyhive()));
  }
}
