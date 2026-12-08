# `zerno`

An experimental adapter over [`@automerge/automerge-repo`](https://github.com/automerge/automerge-repo/tree/main/packages/automerge-repo) and [`@automerge/automerge-repo-keyhive`](https://www.npmjs.com/package/@automerge/automerge-repo-keyhive) for building local-first applications with identities, documents, and cryptographic capabilities.

https://github.com/user-attachments/assets/250307b5-591c-4510-998a-d954c3e4a75c

## Installation

```bash
pnpm install
```

## Usage

- [`zerno-core`](./packages/core) is the core library that provides the main Zerno functionality. It builds on top of Automerge Repo and Keyhive, adding identity management, document handling, and powers backed by cryptographic capabilities.

- [`zerno-react`](./packages/react) provides React bindings for `zerno-core`. It provides React components and hooks for using the Zerno instance, observing documents, handling synchronization progress, and building reactive local-first applications.

## Examples

- [`zerno-repl`](./examples/repl/) demonstrates a minimal setup with Zerno

- [`zerno-chat`](./examples/chat/) demonstrates a simple real-time chat in the terminal

- [`zerno-web`](./examples/web/) demonstrates a real-time chat in the browser, using both `zerno-core` and `zerno-react`
