# `zerno-core`

Local-first documents that people share by identity: a thin adapter over
[`@automerge/automerge-repo`](https://github.com/automerge/automerge-repo/tree/main/packages/automerge-repo)
and [`@automerge/automerge-repo-keyhive`](https://www.npmjs.com/package/@automerge/automerge-repo-keyhive).
Every device has all of its data, works offline and syncs through a relay that
cannot read it.

## The idea

| Word | What it is |
|---|---|
| device | one installation with its own key, `zerno.identity` |
| account | a person: a group of their devices |
| group | accounts with a power each: `relay` < `read` < `edit` < `admin` |
| document | Automerge data that a device made and can share with a group |
| signal | a short message that is never stored: typing, being online |

* Every id is a string: hex for devices, accounts, groups and invites, a url for
  documents.
* A document shared with a group is shared with whoever joins later too.
* A grant never lowers a power. To lower one, revoke and grant again.
* Whoever loses access keeps what they have already received.

## Start

```ts
const backend = await loadBackend({ storage, network, relays });
const zerno = new Zerno({ repo: new Repo({ backend }), backend });

const me = await zerno.accounts.create();
const group = await zerno.groups.create({ admin: me });
const trip = await zerno.documents.create(
  { title: "Trip" },
  { group, power: Power.edit() },
);

// Someone sent `zerno.accounts.code(...)` of their account
const friend = await zerno.accounts.receive(code);
await zerno.groups.grant({ group, member: friend, power: Power.read() });
```

`storage`, `network` and `relays` are those of automerge-repo: IndexedDB in a
browser, `NodeFSStorageAdapter` from `zerno-core/node` in Node.js, a
`WebSocketNetworkAdapter` and the verifying keys of its relays. A complete
program is [`zerno-repl`](../../examples/repl/), React bindings are in
[`zerno-react`](../react/).

## How it is put together

```mermaid
flowchart LR
  invites["zerno.invites"] --> accounts["zerno.accounts"] --> identity["zerno.identity"]
  documents["zerno.documents"] --> groups["zerno.groups"]
  versioned["VersionedDocuments"] --> documents
  presence["Presence"] --> signals["zerno.signals"]
  power["zerno.power"]

  documents --> repo["automerge-repo<br/><i>merges and stores</i>"]
  identity & accounts & groups & power & invites --> keyhive["keyhive<br/><i>encrypts, knows the powers</i>"]
  signals --> backend["KeyhiveBackend<br/><i>connects to the relay</i>"]
```

## API

Written by `pnpm --filter zerno-core docs` from the comments in `src`, which
`build` runs too. Change the comments, not this part.

<!-- api -->

### `zerno`

```ts
onKeyhiveChange(listener: () => void): () => void
```

Calls `listener` whenever accounts, groups or powers change, here or elsewhere

```ts
compact(): Promise<void>
```

Folds the keyhive events stored since the start into its archive. The next
start does it otherwise, several times slower.

### `zerno.documents`

Documents that sync between devices. `create`, `change` and `delete` resolve
once the change is stored on this device; the relay gets it later.

```ts
const trip = await zerno.documents.create<Trip>({ title: "Alps", places: [] });
await trip.change((d) => d.places.push("Zermatt"));

const same = await zerno.documents.find<Trip>(trip.url);
console.log(same.fullDoc().places); // ["Zermatt"]
```

```ts
create<T>(
  initialValue: T,
  sharedWith?: SharedWith,
): Promise<DocHandle<T, KeyhiveExtensions>>
```

Creates a document that only this device can open, or the members of a
group too. Values read from other documents can be used as they are.

```ts
get<T>(id: AutomergeUrl): DocHandle<T, KeyhiveExtensions> | undefined
```

The document if it is open and readable now. Never waits for the relay

```ts
isLocked(id: AutomergeUrl): boolean
```

Whether the document came to this device without the keys that open it. It
counts as loading meanwhile. For a moment also while it is being decrypted.

```ts
find<T>(
  id: AutomergeUrl,
  options?: AbortOptions,
): Promise<DocHandle<T, KeyhiveExtensions>>
```

Opens a document, waiting while it is unavailable: one that someone shared
becomes readable only once its keys arrive. Gives up after two minutes
unless there is a `signal`.

```ts
lookUp<T>(
  id: AutomergeUrl,
  options?: AbortOptions,
): Promise<DocHandle<T, KeyhiveExtensions> | undefined>
```

Opens a document, `undefined` if it is unavailable: neither this device nor
the relay has it, or its keys have not arrived. Does not wait for them.

```ts
delivered<T>(
  document: DocHandle<T, KeyhiveExtensions>,
  options?: AbortOptions,
): Promise<void>
```

Resolves once a relay has all that this device knows of the document. It
goes by what the relay says from now on, so call it right after `change`,
before awaiting that. Without a connection it waits for one.

```ts
delete(id: AutomergeUrl): Promise<void>
```

Deletes the document

```ts
versioned<T extends Versioned>(
  options: VersionedOptions<T>,
): VersionedDocuments<T>
```

Documents of one type whose format changes over time

### `zerno.power`

Who can do what with one document. To share many documents with the same
people use a group.

```ts
const id = trip.url;
await zerno.power.grant({ id, member: friend, power: Power.edit() });

const power = await zerno.power.getPower({ id, member: friend });
if (power?.atLeast(Power.edit())) console.log("They can change it");
```

```ts
grant(args: {
  id: AutomergeUrl;
  member: string;
  power: Power;
}): Promise<void>
```

Gives a device or an account power over the document. Never lowers it

```ts
revoke(args: { id: AutomergeUrl; member: string }): Promise<void>
```

Takes all the power over the document from the member

```ts
members(id: AutomergeUrl): Promise<Member[]>
```

The devices with power over the document, directly or through groups

```ts
getPower(args: {
  id: AutomergeUrl;
  member: string;
}): Promise<Power | undefined>
```

The power of a device or an account, `undefined` if it has none

```ts
hasAtLeast(args: {
  id: AutomergeUrl;
  member: string;
  power: Power;
}): Promise<boolean>
```

Whether a device or an account has at least this power

```ts
maker(id: AutomergeUrl): Promise<string | undefined>
```

The device that made the document: a document signs its first delegation
itself, so nobody can make one in the name of someone else. `undefined`
while the document is unknown, or if it names several devices, which only
a dishonest client does.

### `zerno.identity`

Who this device is. Its key never leaves the storage of the backend.

```ts
// They send you the contact card of their device
const contactCard = await zerno.identity.contactCard();

// You give that one device a document
const device = await zerno.identity.receive(contactCard);
await zerno.power.grant({ id: trip.url, member: device, power: Power.read() });
```

```ts
id: string
```

The id of this device

```ts
contactCard(): Promise<string>
```

What others need before they can give this device any power

```ts
receive(contactCard: string): Promise<string>
```

Takes someone's contact card and returns the id of their device

### `zerno.groups`

Groups of accounts. A document added to a group is shared with every member,
including the ones that join later, at the lower of the two powers: of the
member in the group, and of the group over the document.

```ts
const group = await zerno.groups.create({ admin: me });
await zerno.groups.addDocument({ group, id: trip.url, power: Power.edit() });

// May read the trip, also from devices that they link later
await zerno.groups.grant({ group, member: friend, power: Power.read() });

// To give less than before, revoke and grant again
await zerno.groups.revoke({ group, member: friend });
```

```ts
create(args: { admin: string }): Promise<string>
```

Creates a group that every device of the account `admin` administers

```ts
grant(args: {
  group: string;
  member: string;
  power: Power;
}): Promise<void>
```

Adds an account. Never lowers its power: revoke it first for that

```ts
revoke(args: { group: string; member: string }): Promise<void>
```

Removes a member. What they have already received stays with them

```ts
members(group: string): Promise<GroupMember[]>
```

The accounts in the group. Invites are not listed

```ts
addedBy(args: {
  group: string;
  member: string;
  through?: string;
}): Promise<AddedBy | undefined>
```

Who let a member in first. `undefined` for the one who created the group,
and when several people changed the power of the member since: keyhive does
not keep which of them came first. For `through` see `holders`.

```ts
getPower(args: {
  group: string;
  member: string;
}): Promise<Power | undefined>
```

The power of an account or an invite, `undefined` if it is not in the group

```ts
addDocument(args: {
  group: string;
  id: AutomergeUrl;
  power: Power;
}): Promise<void>
```

Shares a document with the group. A new one is shared right away with
`documents.create(value, { group, power })`.

```ts
addGroup(args: {
  group: string;
  member: string;
  power: Power;
}): Promise<void>
```

Everyone in the group `member` gets into `group`, with at most `power`

```ts
documents(group: string): Promise<GroupDocument[]>
```

The documents added to the group itself, and which device made each

```ts
holders(args: {
  group: string;
  power: Power;
  through?: string;
}): Promise<Map<string, Set<string>>>
```

The devices and accounts that ever had at least `power` in the group, also
those who left. A device comes with its accounts.

It looks through everything the group reaches. With thousands of documents
ask `through` another group that this one is in and that has few.

```ts
known(group: string, signal?: AbortSignal): Promise<void>
```

Resolves once this device has heard of the group

### `zerno.accounts`

An account is a person: a keyhive group whose admins are their devices. What
the account has power over, every device has, also the ones linked later.

```ts
const me = await zerno.accounts.create();

// Another device of yours sends its contact card, and this one links it
await zerno.accounts.link({ account: me, contactCard });

// What others need to share something with you
const code = await zerno.accounts.code(me);
```

```ts
create(): Promise<string>
```

Creates an account with this device in it

```ts
link(args: { account: string; contactCard: string }): Promise<void>
```

Adds another device by its contact card

```ts
canUnlink(args: { account: string; device: string }): Promise<boolean>
```

Whether this device can remove `device`. Not if it was linked by it, also
through others: it would remove itself, and everyone linked the same way.

```ts
unlink(args: { account: string; device: string }): Promise<void>
```

Removes a device, see `canUnlink`, also from the groups that it
created. What it has already received stays on it, and so does its power
over the documents that it created.

```ts
devices(account: string): Promise<string[]>
```

The devices of the account

```ts
owner(args: {
  device: string;
  accounts: Iterable<string>;
}): Promise<string | undefined>
```

Which of `accounts` the device is of, or was before it was unlinked. With
`power.maker` it says who wrote a document.

```ts
code(account: string): Promise<string>
```

What someone needs to share documents with the account: the delegations of
its current devices and one prekey of each. It does not grow with the
number of documents or with the history of devices.

```ts
receive(code: string): Promise<string>
```

Takes someone's `code` and returns the id of their account

```ts
mine(): Promise<string[]>
```

The accounts this device is or was in. None before it is linked to one

### `zerno.invites`

Invites let one person join a group without exchanging account codes. An
invite is a throwaway keyhive identity in the group; whoever holds its
secret assumes it and adds their own account. Each invite is for one
person: a second redemption of the same identity misses the keys of
documents added after the first one.

```ts
// Put both into a link: whoever opens it can join once
const { secret } = await zerno.invites.create({ group, power: Power.edit() });

// On the other side
const account = await zerno.accounts.create();
await zerno.invites.redeem({ group, secret, account, network, relays });
```

```ts
create(args: { group: string; power: Power }): Promise<Invite>
```

Adds an invite to the group. Whoever gets `secret` can join with `power`

```ts
redeem(args: {
  group: string;
  secret: Uint8Array;
  account: string;
  network: NetworkAdapter[];
  relays: Uint8Array[];
  signal?: AbortSignal;
}): Promise<void>
```

Assumes the invite, waits until it is in the group, adds `account` with the
invite's power and waits until this replica sees the account there.
Rejects with `InviteUsedError` if the invite already let someone in,
and with `InviteRevokedError` once it sees the invite revoked. A
used invite its creator revoked since looks revoked: the revocation signs
the member in again, without the invite.

```ts
joinedBy(args: {
  group: string;
  id: string;
}): Promise<string | undefined>
```

The account that the invite let into the group, if it was used

### `zerno.signals`

Short messages that are never stored. Anyone who knows the address hears
them, and the relay reads them unless there is a key, so keep both in a
document and replace them once someone should stop hearing.

```ts
// Keep both in a document that the group can read
const address = zerno.signals.address();
const key = zerno.signals.key();

const typing = zerno.signals.presence<true>({
  key,
  repeatMs: 3000,
  read: (value) => value === true || undefined,
  onChange: (states) => console.log("Typing:", [...states.keys()]),
});
typing.join(address);
typing.share(true);
```

```ts
address(): string
```

A random address, no document has it

```ts
key(): string
```

A random key to encrypt signals with

```ts
open(
  address: string,
  onSignal?: (signal: Signal) => void,
  key?: string,
): SignalChannel
```

Calls `onSignal` for everyone else's signals until the channel is closed.
With a `key` only those who have it can read them.

```ts
presence<State>(options: PresenceOptions<State>): Presence<State>
```

Who is here and what they are doing: online, typing, a caret. It repeats
what you share, answers whoever comes and forgets who fell silent.

### `VersionedDocuments`

Documents of one type whose format changes over time.

```ts
const tasks = zerno.documents.versioned<Task>({
  version: 2,
  migrations: {
    2: { edit: async () => (d) => (d.tags = []) },
  },
});

const task = await tasks.migrate(await tasks.find(url));
```

```ts
create(initialValue: T, sharedWith?: SharedWith): Promise<Handle<T>>
```

Creates a document of the current version

```ts
find(url: AutomergeUrl, options?: AbortOptions): Promise<Handle<T>>
```

The document in use now, also when `url` is of one it replaced

```ts
status(doc: T): DocumentStatus
```

What this build of the app can do with the document

```ts
migrate(document: Handle<T>): Promise<Handle<T>>
```

Brings the document to the current version and returns the one in use now.
Safe to stop anywhere and to run on several devices at once: they end up
at the same document.

### `Presence`

Who is here and what they are doing, never stored. A device that shares
nothing hears the others and sends nothing.

```ts
join(address: string | undefined, others: string[] = []): void
```

Shares at `address` and hears whoever is there or at one of `others`. What
is not an address is left out, so they can come from someone else.

```ts
share(state: State | undefined, isUrgent = false): void
```

Tells the others what this device does and repeats it, `undefined` once it
is gone. Of many changes in a row only the newest is sent, unless one
`isUrgent`.

```ts
close(): void
```

Tells the others that this device is gone and stops hearing them

### Functions

```ts
function loadBackend(
  options: KeyhiveBackendOptions,
): Promise<KeyhiveBackend>
```

A keyhive backend that also opens what earlier versions of Zerno stored

```ts
function isSignalAddress(value: unknown): value is string
```

Keyhive takes an address for a document id, which is a public key: only some
of the 32-byte values are one, and opening another breaks its sync. Check an
address that someone else wrote.

```ts
function toHex(bytes: Uint8Array): string
```

```ts
function fromHex(hex: string): Uint8Array
```

```ts
function toBase64(bytes: Uint8Array): string
```

```ts
function fromBase64(value: string): Uint8Array
```

Errors to catch: `InviteRevokedError`, `InviteUsedError`.

### Types

```ts
type DocumentStatus = "current" | "old" | "replaced" | "newer";
```

- `current`: made for this version of the app
- `old`: waits to be migrated
- `replaced`: another document took its place, nobody should write this one
- `newer`: made by a newer version of the app

```ts
type Migration<T> =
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
```

```ts
interface Versioned {
  version?: number /* 1 when missing */;
  next?: AutomergeUrl /* The document that replaced this one */;
}
```

A document with a version, for itself and everything it points to. Its parts
have none, so they never disagree about it.

```ts
interface VersionedOptions<T> {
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
```

```ts
interface SharedWith {
  group: string;
  power: Power;
}
```

The group a new document is shared with, and what its members may do

```ts
interface AddedBy {
  account: string;
  /** With an invite that the account made */
  isInvite: boolean;
}
```

```ts
interface GroupDocument {
  url: AutomergeUrl;
  /** The device that made it, and nobody else could have */
  device: string;
}
```

```ts
type GroupMember = Member;
```

```ts
interface Member {
  id: string;
  power: Power;
}
```

```ts
interface Invite {
  /** The id of the invite, a member of the group until it is revoked */
  id: string;
  /** Its signing key and the prekey secrets of its contact card */
  secret: Uint8Array;
}
```

```ts
interface PresenceOptions<State> {
  /** Encrypts what is shared, for those who have it too */
  key?: string;
  /** How often it is said again. Whoever is silent three times as long is gone */
  repeatMs: number;
  /** Checks what another device sent, `undefined` if it is not a state */
  read: (value: unknown) => State | undefined;
  /** Gets everyone who is here now, by the id of their device */
  onChange: (states: Map<string, State>) => void;
}
```

```ts
interface Signal {
  sender: string /* Device id, verified by the relay connection */;
  bytes: Uint8Array;
}
```

```ts
interface SignalChannel {
  /** Best effort: lost while offline or when nobody listens */
  send(bytes: Uint8Array): Promise<void>;
  /** Once what was sent before is out */
  close(): Promise<void>;
}
```

```ts
type DocHandle<T> = RepoDocHandle<T, KeyhiveExtensions>;
```

A document handle of a Repo on the keyhive backend

<!-- /api -->
