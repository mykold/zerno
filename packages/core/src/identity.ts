import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";
import { ContactCard, Identifier } from "@keyhive/keyhive/slim";

import { fromBase64, toBase64, toHex } from "./bytes.js";

/** Encodes a contact card as a base64 string */
export function encodeContactCard(card: ContactCard): string {
  return toBase64(card.toBytes());
}

/** Decodes a base64 contact card encoded by {@link encodeContactCard} */
export function decodeContactCard(value: string): ContactCard {
  try {
    return ContactCard.fromBytes(fromBase64(value));
  } catch (cause) {
    throw new Error("Invalid contact card", { cause });
  }
}

export class IdentityService {
  constructor(private readonly local: LocalKeyhive) {}

  id(): Identifier;
  id(repr: "object"): Identifier;
  id(repr: "bytes"): Uint8Array;
  id(repr: "string"): string;

  id(
    repr: "object" | "bytes" | "string" = "object",
  ): Identifier | string | Uint8Array {
    const bytes = this.local.id.toBytes();
    switch (repr) {
      case "object":
        return new Identifier(bytes);
      case "bytes":
        return bytes;
      case "string":
        return toHex(bytes);
    }
  }

  async contactCard(): Promise<ContactCard>;
  async contactCard(repr: "object"): Promise<ContactCard>;
  async contactCard(repr: "string"): Promise<string>;

  async contactCard(
    repr: "object" | "string" = "object",
  ): Promise<ContactCard | string> {
    const contactCard = await this.local.getExistingContactCard();
    switch (repr) {
      case "object":
        return contactCard;
      case "string":
        return encodeContactCard(contactCard);
    }
  }
}
