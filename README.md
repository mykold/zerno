# `zerno`

An experimental adapter over [`@automerge/automerge-repo`](https://github.com/automerge/automerge-repo/tree/main/packages/automerge-repo) and [`@automerge/automerge-repo-keyhive`](https://www.npmjs.com/package/@automerge/automerge-repo-keyhive) for building local-first applications with identities, documents, and cryptographic capabilities.

https://github.com/user-attachments/assets/d238c313-eaf4-4b3c-a0c2-12c422d4c629

```ts
const me = await zerno.accounts.create();
const group = await zerno.groups.create({ admin: me });

// Works offline, and syncs through a relay that cannot read it
const trip = await zerno.documents.create({ title: "Alps" }, { group, power: Power.edit() });
await trip.change((d) => (d.title = "Alps in June"));

// `friend` can read everything in the group, also what is added later
await zerno.groups.grant({ group, member: friend, power: Power.read() });
```

```mermaid
flowchart LR
  web["zerno-web"] --> react["zerno-react"] --> core["zerno-core"]
  web --> core
  repl["zerno-repl"] --> core
  desktop["zerno-desktop"] -- "shows" --> web
  core --> repo["automerge-repo<br/><i>merges changes</i>"]
  core --> keyhive["keyhive<br/><i>encrypts, says who can do what</i>"]
```

Keyhive is an alpha and had no security audit yet, so do not trust it with secrets.

## Installation

Needs Node.js 22 or newer and [pnpm](https://pnpm.io).

```bash
pnpm install
```

## Packages

- [`zerno-core`](./packages/core) is the core library that provides the main Zerno functionality. It builds on top of Automerge Repo and Keyhive, adding accounts with several devices, groups, invites, documents that change their format, and powers backed by cryptographic capabilities.

- [`zerno-react`](./packages/react) provides React bindings for `zerno-core`. Its hooks read documents, powers and who is online, and render again when any of it changes.

Keyhive itself comes from [`vendor/keyhive`](./vendor/keyhive): the released version with a patch that makes it load faster. Its README says what the patch does and how to move it to a new version.

## Examples

- [`zerno-repl`](./examples/repl/) is the smallest setup: one shared document in a terminal

- [`zerno-web`](./examples/web/) is a private space for a small group: chat, notes, boards and events in one channel. Its README explains how such an app is put together

- [`zerno-desktop`](./examples/desktop/) is `zerno-web` as an app for Windows and Linux
