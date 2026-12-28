# `zerno-repl`

An interactive CLI around one shared document, the smallest example of
[`zerno-core`](../../packages/core).

## Architecture

The REPL runs [`@automerge/automerge-repo`](https://github.com/automerge/automerge-repo) 3.0
with keyhive inside the repo: a `KeyhiveBackend` from
[`@automerge/automerge-repo-keyhive`](https://www.npmjs.com/package/@automerge/automerge-repo-keyhive)
encrypts every document and decides who may relay, read, edit or administer it,
using [`@keyhive/keyhive`](https://github.com/inkandswitch/keyhive) for the
cryptography. Documents sync over [Subduction](https://github.com/inkandswitch/subduction):
peers exchange encrypted updates through a relay that cannot read them.

Data is stored on disk by `NodeFSStorageAdapter` from `zerno-core/node`. The
REPL itself only calls `zerno-core`: `zerno.identity`, `zerno.documents` and
`zerno.power`.

By default it connects to `wss://subduction.mykold.xyz`. Point it at another
relay with `RELAY_URL` and the relay's verifying key (base64) in `RELAY_KEY`.
[The main README](../../README.md#relay) shows how to run one.

## Usage

Start two independent peers. `ZERNO_DIR` keeps each one's identity, storage and
opened document apart, so the second acts as a separate client.

```sh
# Peer 1
ZERNO_DIR=".zerno/1" pnpm start

# Peer 2
ZERNO_DIR=".zerno/2" pnpm start
```

## Example workflow

On first start each peer creates a document. Print Peer 1's document URL:

```text
Peer 1> doc
automerge:smV9hAuz...
```

To grant Peer 2 power, Peer 1 needs Peer 2's contact card:

```text
Peer 2> me contact-card
S0hQAJSrhhkU7ra0OFzopauj9+Co8TFOvy0mA/0+DXAc...
```

Grant it from Peer 1 and check the members. The `relay` member is the relay,
which may store and forward the document but not read it.

```text
Peer 1> doc grant edit S0hQAJSrhhkU7ra0OFzopauj9+Co8TFOvy0mA/0+DXAc...
INFO: Power granted to device '94ab8619...'
Peer 1> doc members
{"id":"94e7a402...","power":"Admin"}
{"id":"94ab8619...","power":"Edit"}
{"id":"f684956f...","power":"Relay"}
```

Open the document on Peer 2. The REPL stores the URL and exits; start it again
to use the document.

```text
Peer 2> doc open automerge:smV9hAuz...
INFO: document url successfully updated
INFO: restart the program to apply this change
```

Edit on one peer and read on the other:

```text
Peer 1> doc title set Hello World
Peer 2> doc title
Hello World
```

## Commands

| Command | Description |
| --- | --- |
| `exit` | Flush changes and exit. |
| `clear` | Clear the terminal. |
| `me` | Print the id and the contact card of this device. |
| `me id` | Print the id of this device (hex). |
| `me contact-card` | Print the contact card (base64), for another peer's `doc grant`. |
| `doc` | Print the opened document's URL. |
| `doc title` | Print the document title. |
| `doc title set <value>` | Change the title. |
| `doc open <url>` | Store another document's URL and exit; it opens on the next start. |
| `doc members` | List who has power over the document. |
| `doc grant <power> <contact-card>` | Grant a contact card power over the document. |

Powers, each including the ones before it:

| Power | Description |
| --- | --- |
| `relay` | Stores and forwards encrypted updates, cannot read them. |
| `read` | Reads the document. |
| `edit` | Reads and changes it. |
| `admin` | Everything, including granting powers to others. |
