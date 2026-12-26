# `zerno-web`

A chat in the browser built on `zerno-core` and `zerno-react`. Running at [zerno.mykold.xyz](https://zerno.mykold.xyz).

https://github.com/user-attachments/assets/d238c313-eaf4-4b3c-a0c2-12c422d4c629

## Development

```bash
pnpm dev
```

## Architecture

There is no server with a database. Every device keeps its own copy of the data, works on it offline, and syncs the changes through a relay that sees only encrypted bytes.

```mermaid
flowchart TB
  components["components, hooks<br/><i>React, what is on the screen</i>"]
  services["service/<br/><i>WorkspaceService, ChannelService, MessageService, ...<br/>the only place that changes documents</i>"]
  core["zerno-core, zerno-react<br/><i>identities, documents, groups, powers</i>"]
  repo["automerge-repo<br/><i>merges changes</i>"]
  keyhive["keyhive<br/><i>encrypts, says who can do what</i>"]
  storage[("On the device<br/><i>IndexedDB, or zerno.db in the desktop app</i>")]
  relay(["Relay<br/><i>passes on what it cannot read</i>"])
  others["Other devices"]

  components --> services --> core
  core --> repo & keyhive
  repo & keyhive --> storage
  repo & keyhive <--> relay <--> others
```

### Documents

The data is a graph of [Automerge](https://automerge.org) documents. A document points to another one by its `AutomergeUrl`, and a link on its own loads nothing: the other document is opened when something asks for it. It all starts from one URL, that of your workspace.

```mermaid
flowchart TB
  Workspace["<b>ZernoWorkspace</b><br/>devices, contacts, drafts,<br/>what is read, order of channels"]
  Profile["<b>ZernoProfile</b><br/>name, avatar, last seen"]
  Channel["<b>ZernoChannel</b><br/>name, icon, owner"]
  Shared["<b>ZernoShared</b><br/>list of notes, invites"]
  Index["<b>ZernoIndex</b><br/>one for each device"]
  Messages["<b>ZernoMessageList</b><br/>up to 300 messages,<br/>reactions and votes of its author"]
  Older["<b>ZernoMessageList</b><br/>the page before"]
  Files["<b>ZernoFileList</b><br/>bytes of files"]
  Note["<b>ZernoNote</b><br/>title, text"]
  Board["<b>ZernoBoard</b><br/>columns, cards"]
  Directory{{"directory<br/><i>keyhive group</i>"}}

  Workspace -- "profileUrl" --> Profile
  Workspace -- "channelUrls[ ], savedUrl" --> Channel
  Channel -- "shared" --> Shared
  Channel -- "directory" --> Directory
  Directory -- "its documents" --> Index
  Index -- "profile" --> Profile
  Index -- "messages" --> Messages
  Messages -. "previous" .-> Older
  Messages -. "messages[ ].files[ ].list" .-> Files
  Index -. "files" .-> Files
  Shared -. "notes" .-> Note
  Shared -. "notes, kind: board" .-> Board
```

A solid arrow is opened at the start, a dashed one only when it is needed:

| Link | Opened |
|---|---|
| Channels, their indexes, the newest page of everyone, profiles | At the start: the sidebar counts unread messages |
| `previous` | When you scroll up to it |
| Files | When the message is on the screen, those over the limit in the settings after a click |
| Notes and boards | When you open the list of notes, or see one in the chat |

- **Nobody writes into someone else's messages.** Each device has its own `ZernoMessageList` in a channel, and the chat puts them all together, sorted by `clock`. Your reaction to a message is in your list, not in that of its author.
- **Pages keep it fast.** Automerge keeps the history of a document forever, so a list that is full gets a new page, linked by `previous`.
- **Indexes have no link to them.** A list of links in the channel would have to be writable by everyone. Keyhive knows which documents are in the `directory` and which device made each of them.
- **Some keys are not links.** `drafts`, `lastRead` and `order` in the workspace have the URL of a channel as a key, only to say which channel they are about.

### Who can do what

An account is a keyhive group of its devices. A channel has a group too, and its members are accounts. The powers are `relay` < `read` < `edit` < `admin`. Who cannot read a document has no key to it, and every device refuses changes signed by someone who never could edit it.

```mermaid
flowchart LR
  Device["Your devices"] -- "are in" --> Account{{"Account"}}
  Account -- "is in" --> Group{{"Group of the channel"}}
  Group -- "read" --> Channel["ZernoChannel"]
  Admins{{"Accounts of admins"}} -- "admin" --> Channel
  Group -- "edit" --> Writable["ZernoShared<br/>ZernoNote, ZernoBoard"]
  Group -- "read" --> Own["ZernoMessageList<br/>ZernoFileList<br/>ZernoProfile"]
  Group -- "read" --> Directory{{"directory"}}
  Directory -- "read" --> Index["ZernoIndex"]
  Account -- "edit" --> Private["ZernoWorkspace<br/>your ZernoProfile"]
```

A member gets the lower of two powers, their own in the group and that of the group over the document. So someone with `read` cannot edit notes, and nobody but an admin can rename the channel.

The device that made a document always keeps its own power over it: that is how you write messages into a list that others only read.
