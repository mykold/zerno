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

## Relay

Devices sync through a relay that cannot read what it passes on. The examples use `wss://subduction.mykold.xyz`, and you can run your own. It is one program, [Subduction](https://github.com/inkandswitch/subduction).

Best take the version that `wss://subduction.mykold.xyz` runs, [`v0.23.0-nightly.2026-12-19`](https://github.com/inkandswitch/subduction/releases/tag/v0.23.0-nightly.2026-12-19): the protocol is an alpha and changes often, so another one may not work.

```bash
./subduction server --socket 127.0.0.1:8944 --service-name localhost:8944 \
  --data-dir ./data --key-file ./server.key --create-key-file
```

- `--service-name` is the address without `ws://` or `wss://`, for example `relay.example.com`. With another one no device can connect. A page on HTTPS connects only to `wss://`.
- The apps need the key of the relay, its `Peer ID` from the log in base64: `echo <peer id> | xxd -r -p | base64`. Keep `server.key`, with another one the key changes.
- Set the address and the key in Settings, Advanced of `zerno-web`, in [`relay.ts`](./examples/web/src/relay.ts) for everyone who opens your build, or in `RELAY_URL` and `RELAY_KEY` of `zerno-repl`. All members of a channel need the same relay.

Optional: `zerno-web` can notify while it is closed if [`push-proxy.js`](./examples/web/push-proxy.js) runs next to the relay. Start it with `node push-proxy.js 8945` and lead `/push` of the relay's address to it. It keeps nothing and cannot read the notifications. Without it everything else works the same.

Optional: files over 10 MB need [`file-store.js`](./examples/web/file-store.js) next to the relay. Start it with `node file-store.js --dir ./files --space 500MB` and lead `/files` of the relay's address to port 8946. It gets only encrypted pieces, never takes more space than you give it, and deletes files by itself: the more of the space a file takes, the sooner. Anyone who knows the address can put files there. Behind a proxy add `--address-header` with the header that has the address of the visitor, or everyone shares one part of the space.

## Examples

- [`zerno-repl`](./examples/repl/) is the smallest setup: one shared document in a terminal

- [`zerno-web`](./examples/web/) is a private space for a small group: chat, notes, boards and events in one channel. Its README explains how such an app is put together

- [`zerno-desktop`](./examples/desktop/) is `zerno-web` as an app for Windows and Linux
