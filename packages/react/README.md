# `zerno-react`

React bindings for [`zerno-core`](../core/): components read documents, powers
and who is here through hooks, and render again when any of it changes, on this
device or on another one.

`zerno-core` answers when it is asked, `zerno-react` keeps the answer fresh. To
change something, call the same `zerno-core` as without React. Everything it
exports comes from here too, so an app can import both from `zerno-react`.

## Start

```tsx
import { ZernoProvider, useDocument, type AutomergeUrl } from "zerno-react";

// How to make `zerno` is in the README of zerno-core
createRoot(document.getElementById("root")!).render(
  <ZernoProvider zerno={zerno}>
    <TripPage url={url} />
  </ZernoProvider>,
);

interface Trip {
  title: string;
  places: string[];
}

function TripPage({ url }: { url: AutomergeUrl }) {
  const [trip, changeTrip] = useDocument<Trip>(url);
  if (!trip) return <p>Loading</p>;

  return (
    <>
      <h1>{trip.title}</h1>
      <ul>
        {trip.places.map((place) => (
          <li key={place}>{place}</li>
        ))}
      </ul>
      <button onClick={() => changeTrip((d) => d.places.push("Zermatt"))}>
        Add Zermatt
      </button>
    </>
  );
}
```

There is no request and no "save": `changeTrip` writes on this device, the page
shows it at once, and the others get it through the relay, now or when they are
online again.

## Which hook

| You want to | Use | Renders again |
|---|---|---|
| Show a document | `useDocument` | After every change of it |
| Show one field of a document that changes a lot | `useDocHandle` + `useDocSelector` | When that field changes |
| Only change a document | `useDocHandle` | When it is loaded |
| Show a list of documents | `useDocuments` | After a change of any of them |
| Let people write one text together | `useDocText` | As you or others type |
| Tell "loading" from "no access" | `useDocumentProgress` | When that changes |
| Hide what someone may not do | `usePower` | When their power changes |
| Show who is in a group | `useGroupMembers` | When someone joins or leaves |
| Show who is online or typing | `usePresence` | When someone comes, goes or does something else |
| Ask `zerno-core` anything else about people | `useKeyhive` | When the answer is another one |

```mermaid
flowchart LR
  subgraph documents["What is written"]
    useDocument --> useDocHandle
    useDocuments --> useDocHandles
    useDocSelector
    useDocText
  end
  subgraph people["Who can do what"]
    usePower --> useKeyhiveVersion
    useGroupMembers --> useKeyhiveVersion
    useDevices --> useKeyhiveVersion
    useKeyhive --> useKeyhiveVersion
  end
  subgraph now["What is not stored"]
    usePresence
  end
  useDocHandle & useDocHandles --> repo["zerno.repo"]
  useKeyhiveVersion --> keyhive["zerno.onKeyhiveChange"]
  usePresence --> signals["zerno.signals"]
```

## Good to know

- **Loading.** Without `suspense` a hook gives `undefined` until the document is
  here. With `{ suspense: true }` the component waits in the nearest
  `<Suspense>`, and the type has no `undefined`. A document that someone has just
  shared is unavailable until its keys arrive, and the hooks wait through that.
- **Selectors return what is in the document.** `useDocSelector` compares with
  `===`, so a new object or array each time would render without end. Take a
  field, or a string or a number made of several.
- **Lists of urls.** `useDocuments` and `useDocHandles` go by the urls, so a new
  array with the same ones opens nothing again.
- **Powers are for the interface.** Hiding a button is a courtesy: every device
  refuses changes of those who may not write anyway.
- **Every change is kept forever.** Do not write a letter at a time or where the
  mouse is. `useDocText` waits for a pause, `usePresence` stores nothing.

## API

Written by `pnpm --filter zerno-react docs` from the comments in `src`, which
`build` runs too. Change the comments, not this part.

<!-- api -->

### Provider

#### `ZernoProvider`

```ts
function ZernoProvider({
  zerno,
  children,
}: ZernoProviderProps): React.JSX.Element
```

Gives `zerno` to all the hooks below it.

```tsx
createRoot(document.getElementById("root")!).render(
  <ZernoProvider zerno={zerno}>
    <App />
  </ZernoProvider>,
);
```

#### `useZerno`

```ts
function useZerno(): Zerno
```

The instance from the provider, to do something that is not a hook.

```tsx
const zerno = useZerno();
const create = () => zerno.documents.create({ title: "Trip" });
```

### One document

#### `useDocument`

```ts
function useDocument<T>(
  id: AutomergeUrl,
  params: { suspense: true },
): [Doc<T>, UseDocumentChangeFn<T>]

function useDocument<T>(
  id?: AutomergeUrl,
  params?: { suspense?: false },
): [Doc<T>, UseDocumentChangeFn<T>] | [undefined, UseDocumentChangeFn<T>]
```

Subscribes to an Automerge document, re-rendering on every change.

Use this for whole-document UI. If a component only reads one field,
prefer `useDocHandle` + `useDocSelector` so unrelated field changes
don't re-render it.

```tsx
const [doc, changeDoc] = useDocument<Counter>(url);
if (!doc) return <Spinner />;
return <button onClick={() => changeDoc(d => d.count++)}>{doc.count}</button>;

// or, to suspend instead of checking for `undefined`:
const [doc, changeDoc] = useDocument<Counter>(url, { suspense: true });
```

#### `useDocHandle`

```ts
function useDocHandle<T>(
  id: AutomergeUrl,
  params: UseDocHandleSuspendingParams,
): DocHandle<T>

function useDocHandle<T>(
  id?: AutomergeUrl,
  params?: UseDocHandleSynchronousParams,
): DocHandle<T> | undefined
```

Returns a `DocHandle<T>` without subscribing the component to its changes.
Waits while the document is unavailable, e.g. until its keys arrive.

Pass this into mutation functions or services (`handle.change(...)`) where
you don't want every keystroke or remote edit to re-render the component.
Pair with `useDocSelector` when you also need to read a slice of it.

```tsx
const handle = useDocHandle<TaskList>(url, { suspense: true });
const addTask = (title: string) =>
  handle.change((d) => d.tasks.push({ title }));
```

#### `useDocSelector`

```ts
function useDocSelector<T, R>(
  handle: DocHandle<T>,
  selector: (doc: T) => R,
): R

function useDocSelector<T, R>(
  handle: DocHandle<T> | undefined,
  selector: (doc: T) => R,
): R | undefined
```

Reads one slice of a handle's document, re-rendering only when that
slice changes — not on every change to the document. Use this instead
of `useDocument` on documents with fields that update independently
and often (e.g. a workspace with a fast-changing message log).

```tsx
const handle = useDocHandle<Workspace>(url, { suspense: true });
const name = useDocSelector(handle, (doc) => doc.name);
```

#### `useDocText`

```ts
function useDocText<T>(
  handle: DocHandle<T>,
  path: Prop[],
  textarea: React.RefObject<TextField | null>,
  { message, pause = PAUSE_MS }: UseDocTextOptions = {},
): [string, (text: string) => void]
```

Binds a `<textarea>` to the collaborative text at `path` in a handle's
document. The text is written once typing pauses, the page is hidden or the
component goes away, and merged with what other peers wrote meanwhile. Their
edits keep the caret where it was in the text around it. Writing creates the
maps missing on the path.

```tsx
const textarea = useRef<HTMLTextAreaElement>(null);
const [text, setText] = useDocText(handle, ["notes", id], textarea);

return (
  <textarea
    ref={textarea}
    value={text}
    onChange={(e) => setText(e.target.value)}
  />
);
```

#### `useDocumentProgress`

```ts
function useDocumentProgress(
  id?: AutomergeUrl,
): DocumentProgress | undefined
```

Monitors the progress of a document, so a component can tell a document
that is still loading from one that is unavailable (e.g. its keys have not
arrived yet).

```tsx
const progress = useDocumentProgress(url);
if (progress === "unavailable") return <p>Waiting for access</p>;
```

### Many documents

#### `useDocuments`

```ts
function useDocuments<T>(
  ids: AutomergeUrl[],
  options?: UseDocHandlesParams,
): [DocMap<T>]
```

Batch version of `useDocument` — subscribes to a set of documents at
once, e.g. rendering a channel list from an array of channel urls.
Documents that are not loaded yet are left out of the map.

```tsx
const [channels] = useDocuments<Channel>(channelUrls); // Map<url, Doc<Channel>>
```

#### `useDocHandles`

```ts
function useDocHandles<T>(
  ids: AutomergeUrl[],
  options?: UseDocHandlesParams,
): DocHandleMap<T>
```

Batch version of `useDocHandle` — for services that mutate several
documents together, e.g. archiving every channel in a workspace.

```tsx
const handles = useDocHandles<Channel>(channelUrls, { suspense: true });
handles.forEach((h) => h?.change((d) => { d.archived = true; }));
```

### People and powers

#### `usePower`

```ts
function usePower(
  id: AutomergeUrl | undefined,
): Power | null | undefined
```

The power of this device over a document — gate UI on it, e.g.
hiding the message input when you only have read power. `undefined`
while it loads, `null` once you have none.

```tsx
const power = usePower(channel.url);
if (!power?.atLeast(Power.edit())) return null;
```

#### `useGroupMembers`

```ts
function useGroupMembers(group: string | undefined): GroupMember[]
```

The accounts in a group with their power. Empty while they load.

```tsx
const members = useGroupMembers(group);
return members.map(({ id, power }) => (
  <li key={id}>
    {id}: {power.toString()}
  </li>
));
```

#### `useDevices`

```ts
function useDevices(account: string | undefined): string[]
```

The devices of an account, also after one is linked or removed. Empty while
they load.

```tsx
const devices = useDevices(account);
return <p>{devices.length} devices</p>;
```

#### `useKeyhive`

```ts
function useKeyhive<T>(ask: () => Promise<T>, initial: T): T
```

What `ask` answers, asked again whenever keyhive changes or `ask` does, so
wrap it in `useCallback`. The last answer stays until there is another one,
and an equal one is the same object.

```tsx
const ask = useCallback(() => zerno.groups.members(group), [zerno, group]);
const members = useKeyhive(ask, []);
```

#### `useKeyhiveVersion`

```ts
function useKeyhiveVersion(): number
```

A number that changes whenever accounts, groups or powers change, here or
elsewhere. `useKeyhive` is this together with a question.

```tsx
const version = useKeyhiveVersion();
useEffect(() => {
  console.log("Someone joined, left or got another power");
}, [version]);
```

### Who is here

#### `usePresence`

```ts
function usePresence<State>(
  options: UsePresenceOptions<State>,
): [Map<string, State>, Presence<State>["share"]]
```

Who is here and what they are doing, by device, and a function that shares
what you do: `undefined` when you are gone. Without it you only listen.
`read` has to stay the same function.

```tsx
const [typing, share] = usePresence({ address, repeatMs: 3000, read });
useEffect(() => share(isTyping || undefined), [share, isTyping]);
```

### Carets

#### `holdCaret`

```ts
function holdCaret<T>(doc: Doc<T>, path: Prop[], position: number): Caret
```

Remembers a place in the text at `path`, to find it again after others have
changed the text.

```ts
const caret = holdCaret(note.fullDoc(), ["text"], textarea.selectionStart);
// Later, whatever was written meanwhile
const position = findCaret(note.fullDoc(), ["text"], caret);
```

#### `findCaret`

```ts
function findCaret<T>(doc: Doc<T>, path: Prop[], caret: Caret): number
```

Where the place is now. Throws when the text does not have the character of
the caret yet.

### Types

```ts
type Caret = { cursor: string; offset: number } | null;
```

A place in a collaborative text that follows edits around it. Held by the
character before it, so that two people who write at the end of a text do
not push each other's caret past their words. `null` is the very start.

```ts
interface ZernoProviderProps {
  zerno: Zerno;
  children: React.ReactNode;
}
```

```ts
type DocHandleMap<T> = Map<AutomergeUrl, DocHandle<T> | undefined>;
```

```ts
type DocMap<T> = Map<AutomergeUrl, Doc<T>>;
```

```ts
type DocumentProgress =
  | "loading"
  | "ready"
  | "unavailable"
  | "deleted"
  | "unloaded"
  | "failed";
```

```ts
interface TextField {
  readonly value: string;
  readonly selectionStart: number;
  readonly selectionEnd: number;
  setSelectionRange(start: number, end: number): void;
}
```

A `<textarea>`, or an editor that can do the same

```ts
type UseDocumentChangeFn<T> = (
  changeFn: ChangeFn<T>,
  options?: ChangeOptions<T>,
) => Promise<void>;
```

```ts
interface UseDocHandlesParams {
  suspense?: boolean;
}
```

```ts
interface UseDocTextOptions {
  /** How long typing has to pause before it is written, in ms. */
  pause?: number;
  /** Stored with every change, such as who made it */
  message?: string;
}
```

```ts
interface UseDocHandleSuspendingParams {
  suspense: true;
}
```

```ts
interface UseDocHandleSynchronousParams {
  suspense?: false;
}
```

```ts
interface UsePresenceOptions<State> extends Omit<
  PresenceOptions<State>,
  "onChange"
> {
  /** Where you share and hear, nothing happens there while it is unknown */
  address: string | undefined;
  /** Where else you only hear */
  others?: string[];
}
```

<!-- /api -->
