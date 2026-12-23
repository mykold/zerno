import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";
import { ContactCard } from "@keyhive/keyhive/slim";

import { fromBase64, toBase64 } from "./bytes.js";
import { idOf } from "./ids.js";

/** Who this device is. Its key never leaves the storage of the backend. */
export class IdentityService {
  /** The id of this device */
  readonly id: string;

  constructor(private readonly local: LocalKeyhive) {
    this.id = idOf(local.id);
  }

  /** What others need before they can give this device any power */
  async contactCard(): Promise<string> {
    return toBase64((await this.local.getExistingContactCard()).toBytes());
  }

  /** Takes someone's contact card and returns the id of their device */
  async receive(contactCard: string): Promise<string> {
    let card: ContactCard;
    try {
      card = ContactCard.fromBytes(fromBase64(contactCard.trim()));
    } catch (cause) {
      throw new Error("Invalid contact card", { cause });
    }
    await this.local.receiveContactCard(card);
    return idOf(card.id);
  }
}
