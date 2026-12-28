import { ImmutableString } from "@automerge/automerge"

/** How a device is told about a channel while its app is closed */
export interface ZernoPush {
  endpoint: ImmutableString
  publicKey: Uint8Array
  secret: Uint8Array
  senderKey: Uint8Array
  senderSecret: Uint8Array
  /** Whoever writes decides whether to tell, an iPhone cannot stay silent */
  about: ImmutableString /* "all" or "forYou" */
  /** Where the app of this device is, it can be another one than yours */
  origin: ImmutableString
}

export function isPush(push: ZernoPush | undefined): push is ZernoPush {
  if (typeof push !== "object" || push === null) return false
  const { endpoint, about, origin } = push
  const { publicKey, secret, senderKey, senderSecret } = push
  return (
    [endpoint, about, origin].every(
      (text) => text instanceof ImmutableString
    ) &&
    [publicKey, secret, senderKey, senderSecret].every(
      (bytes) => bytes instanceof Uint8Array
    )
  )
}
