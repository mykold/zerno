# `zerno-web`

A private space for a small group: chat, notes, boards and events in one channel. It opens from a link, works offline, and only the members can read what is in it. Built on [`zerno-core`](../../packages/core) and [`zerno-react`](../../packages/react), running at [zerno.mykold.xyz](https://zerno.mykold.xyz).

https://github.com/user-attachments/assets/d238c313-eaf4-4b3c-a0c2-12c422d4c629

## Development

```bash
pnpm install # in the root of the repository, builds the packages too
pnpm dev
```

| Command | What it does |
|---|---|
| `pnpm dev` | Runs the app at `localhost:5173`, with the relay from `src/relay.ts` |
| `pnpm typecheck` | Checks the types |
| `pnpm lint`, `pnpm format` | Oxlint and Prettier, the second rewrites files |
| `pnpm build` | Makes `dist`, with the service worker that starts the app offline |

An account made at `localhost` is a real one on that relay, only its data is apart from that of the site. To run a relay of your own, see [the main README](../../README.md#relay).

| Folder of `src` | What is in it |
|---|---|
| `service` | What the app does, without React. The only place that changes documents |
| `hooks` | One file for each domain, named like the services |
| `components` | What is on the screen |
| `lib` | What knows nothing about React: links, the editor, the desktop app |

## Architecture

There is no server with a database. Every device keeps its own copy of the data, works on it offline, and syncs the changes through a relay that sees only encrypted bytes.

```mermaid
flowchart TB
  components["components, hooks<br/><i>React, what is on the screen</i>"]
  services["service/<br/><i>the only place that changes documents</i>"]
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

### Services

`Service` makes one of each and gives them what they need. An arrow means "calls":

```mermaid
flowchart LR
  WorkspaceService --> ProfileService
  MessageService --> OutboxService & PushService
  PushService --> OutboxService & ContentService & NoteService
  PushAddressService --> ContentService
  MessageService --> FileService
  StickerService --> FileService & ChannelService & ContentService
  MessageService & ProfileService & ChannelService --> ContentService
  NoteService & EventService & FileService & DatabaseService --> ContentService
  LargeFileService --> FileService & ContentService
  FileService & NoteService & DatabaseService --> StorageService
```

`ChannelListService`, `DraftService` and `BoardService` call nobody: they only change the document that they are given. `ContentService` is in the middle because it knows where the parts of a channel are.

Every service but `StorageService` works with `zerno.documents`. This is what they ask from the rest of `zerno-core`:

```mermaid
flowchart LR
  WorkspaceService --> identity & accounts & power
  ChannelService --> accounts & groups & power & invites & signals
  MessageService --> accounts & power
  ProfileService --> groups & power & signals
  ContentService --> identity & groups

  subgraph core["zerno-core"]
    identity["zerno.identity"]
    accounts["zerno.accounts"]
    groups["zerno.groups"]
    power["zerno.power"]
    invites["zerno.invites"]
    signals["zerno.signals"]
  end
```

| Service | What it is for |
|---|---|
| `WorkspaceService` | Your account: devices, contacts, linking |
| `ProfileService` | Your name, photo, and who may know that you are online |
| `ChannelListService` | Your list of channels: order, what is read |
| `DraftService` | What you have not sent yet |
| `ChannelService` | A channel, its members and invites |
| `ContentService` | Where the parts of a channel are, and who may write them |
| `MessageService` | Messages, reactions, votes, search |
| `OutboxService` | Which messages no relay has yet |
| `PushService` | Tells the devices of others about your messages, also when the app is closed |
| `PushAddressService` | Where this device is told, and which channels know it |
| `FileService` | Photos and files, sent in chunks |
| `LargeFileService` | Files over 10 MB: loading, playing, asking others for what the server lost |
| `StickerService` | Stickers: those you keep, and one copy of each in a channel |
| `NoteService` | Notes, their history, what is new in them |
| `BoardService`, `EventService` | Two kinds of notes: a board and an event |
| `DatabaseService` | What takes up the place on this device |
| `StorageService` | The database itself |

A component never changes a document. It takes a hook, the hook calls a service:

```tsx
const { service, workspace } = useAppContext()

// Reading: the hook renders again when anyone changes the board
const [board] = useDocument<ZernoBoard>(boardUrl)

// Changing: a method of the service that the document belongs to
await service.channelList.close({ workspace, channelUrl })
```

### Documents

The data is a graph of [Automerge](https://automerge.org) documents. A document points to another one by its `AutomergeUrl`, and a link on its own loads nothing: the other document is opened when something asks for it. It all starts from one URL, that of your workspace.

In the diagrams a solid arrow is opened at the start, a dashed one only when it is needed.

**What is yours.** Only your devices can open the workspace.

```mermaid
flowchart LR
  Workspace["<b>ZernoWorkspace</b><br/>devices, contacts, drafts,<br/>what is read, order of channels"]
  Profile["<b>ZernoProfile</b><br/>name, photo, last seen"]
  Channel["<b>ZernoChannel</b>"]
  Workspace -- "profileUrl" --> Profile
  Workspace -- "channelUrls[ ]" --> Channel
  Workspace -- "savedUrl" --> Saved["<b>ZernoChannel</b><br/>saved messages, only yours"]
```

**What is in a channel.** Some of it everyone writes together, and each device has an index of its own.

```mermaid
flowchart LR
  Channel["<b>ZernoChannel</b><br/>name, icon, owner"]
  Shared["<b>ZernoShared</b><br/>list of notes, invites"]
  Directory{{"directory<br/><i>keyhive group</i>"}}
  Index["<b>ZernoIndex</b><br/>one for each device"]
  Channel -- "shared" --> Shared
  Channel -- "directory" --> Directory -- "its documents" --> Index
```

**What one device wrote.** Its index leads to its newest page of messages.

```mermaid
flowchart LR
  Index["<b>ZernoIndex</b>"]
  Profile["<b>ZernoProfile</b>"]
  Messages["<b>ZernoMessageList</b><br/>up to 300 messages,<br/>reactions and votes of its author"]
  Older["<b>ZernoMessageList</b><br/>the page before"]
  Files["<b>ZernoFileList</b><br/>bytes of files,<br/>hashes of large ones"]
  Stickers["<b>ZernoStickerList</b><br/>stickers with their bytes"]
  Index -- "profile" --> Profile
  Index -- "messages" --> Messages
  Index -. "files" .-> Files
  Index -. "stickers" .-> Stickers
  Messages -. "previous" .-> Older
  Messages -. "messages[ ].files[ ].list" .-> Files & Stickers
```

**What everyone writes together.** All three are in one list, and `kind` says which is which.

```mermaid
flowchart LR
  Shared["<b>ZernoShared</b>"]
  Note["<b>ZernoNote</b><br/>title, text"]
  Board["<b>ZernoBoard</b><br/>columns, cards"]
  Event["<b>ZernoEvent</b><br/>place, answers"]
  Files["<b>ZernoFileList</b>"]
  Shared -. "notes" .-> Note
  Shared -. "notes, kind: board" .-> Board
  Shared -. "notes, kind: event" .-> Event
  Event -. "photo.list" .-> Files
```

| Link | Opened |
|---|---|
| Channels, their indexes, the newest page of everyone, profiles | At the start: the sidebar counts unread messages |
| `previous` | When you scroll up to it, or a search gets that far |
| Files | When the message is on the screen, those over the limit in the settings after a click |
| Stickers of a channel | When you open the panel with stickers, or a message with one is on the screen |
| Notes, boards and events | When you open the list of notes, or see one in the chat. When an event is, `ZernoShared` already knows |

- **Nobody writes into someone else's messages.** Each device has its own `ZernoMessageList` in a channel, and the chat puts them all together, sorted by `clock`. Your reaction to a message is in your list, not in that of its author.
- **A sticker is stored once.** Messages with the same sticker point to one place, also in the list of someone else, so deleting a message leaves its bytes.
- **A large file is not in a document.** It would stay there forever. It is cut into pieces, encrypted with a key of its own and put into a store (`file-store.js`), which deletes it later. The message has the key and the list has the hashes of the pieces. Devices keep the pieces as they are, so whoever has them can bring the file back: `wanted` in `ZernoIndex` asks for it.
- **Pages keep it fast.** Automerge keeps the history of a document forever, so a list that is full gets a new page, linked by `previous`.
- **Indexes have no link to them.** A list of links in the channel would have to be writable by everyone. Keyhive knows which documents are in the `directory` and which device made each of them.
- **Some keys are not links.** `drafts`, `lastRead`, `notesRead` and `order` in the workspace have the URL of a channel as a key, only to say which channel they are about.
- **The format changes only through a migration.** The workspace and the channel have a `version`, see `VersionedDocuments` in [`zerno-core`](../../packages/core).

### Who can do what

An account is a keyhive group of its devices. A channel has a group too, and its members are accounts. The powers are `relay` < `read` < `edit` < `admin`. Who cannot read a document has no key to it, and every device refuses changes signed by someone who never could edit it.

```mermaid
flowchart LR
  Device["Your devices"] -- "are in" --> Account{{"Account"}}
  Account -- "is in" --> Group{{"Group of the channel"}}
  Group -- "read" --> Channel["ZernoChannel"]
  Admins{{"Accounts of admins"}} -- "admin" --> Channel
  Group -- "edit" --> Writable["ZernoShared<br/>ZernoNote, ZernoBoard, ZernoEvent"]
  Group -- "read" --> Own["ZernoMessageList<br/>ZernoFileList<br/>ZernoStickerList<br/>ZernoProfile"]
  Group -- "read" --> Directory{{"directory"}}
  Directory -- "read" --> Index["ZernoIndex"]
  Account -- "edit" --> Private["ZernoWorkspace<br/>your ZernoProfile"]
```

A member gets the lower of two powers, their own in the group and that of the group over the document. So someone with `read` cannot edit notes, and nobody but an admin can rename the channel.

The device that made a document always keeps its own power over it: that is how you write messages into a list that others only read.

## Large files

The pieces are in `lib/sealed-files`: a worker encrypts, stores, sends and loads them, 1 MB at a time, so memory does not grow with the file. A video plays before all of it is here: the player reads `/stream/<id>`, `sw.js` asks the page for the pieces, and the key never leaves the page. `pnpm dev` has a store built in, [the main README](../../README.md#relay) shows how to run one. Without it files up to 10 MB work the same.

## Notifications while the app is closed

Only Apple, Google and the other makers of browsers can wake a closed app, and most of them
take nothing straight from a page. `push-proxy.js` passes it on: it keeps nothing, has no
keys and cannot read what it passes. `pnpm dev` has it built in, [the main README](../../README.md#relay)
shows how to run it next to a relay of your own. The app looks
for it there, then on its own address, and says nothing about closed apps if there is none.
