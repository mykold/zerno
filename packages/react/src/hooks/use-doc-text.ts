import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  getCursor,
  getCursorPosition,
  updateText,
} from "@automerge/automerge-repo/slim";
import type {
  DocHandle,
  DocHandleChangePayload,
} from "@automerge/automerge-repo/slim";
import type { Doc, Prop } from "@automerge/automerge/slim";

// A change is stored forever, so a letter is not worth one
const PAUSE_MS = 1000;

function readText(doc: unknown, path: Prop[]): string | undefined {
  let value = doc as Record<Prop, unknown> | undefined;
  for (const key of path) value = value?.[key] as typeof value;
  if (typeof value !== "string") return undefined;
  return value;
}

/**
 * Binds a `<textarea>` to the collaborative text at `path` in a handle's
 * document. The text is written once typing pauses, the page is hidden or the
 * component goes away; until then it wins over an edit from another peer. An
 * edit from another peer keeps the caret where it was in the text around it.
 * Writing creates the maps missing on the path.
 *
 * @example
 * ```tsx
 * const textarea = useRef<HTMLTextAreaElement>(null);
 * const [text, setText] = useDocText(handle, ["notes", id], textarea);
 *
 * return (
 *   <textarea
 *     ref={textarea}
 *     value={text}
 *     onChange={(e) => setText(e.target.value)}
 *   />
 * );
 * ```
 */
export function useDocText<T>(
  handle: DocHandle<T>,
  path: Prop[],
  textarea: React.RefObject<HTMLTextAreaElement | null>,
): [string, (text: string) => void] {
  const pathKey = JSON.stringify(path);
  const selection = useRef<[number, number] | null>(null);
  const [typed, setTyped] = useState<string>();
  const unwritten = useRef<{
    text: string;
    hadText: boolean;
    timer: ReturnType<typeof setTimeout>;
  }>(undefined);

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const onChange = ({ patchInfo }: DocHandleChangePayload<T>) => {
        const element = textarea.current;
        const before = readText(patchInfo.before, path);
        const after = readText(patchInfo.after, path);
        // Our own edit is already in the textarea, caret included
        if (
          !unwritten.current &&
          element &&
          before &&
          after !== undefined &&
          after !== element.value
        ) {
          const move = (position: number) =>
            getCursorPosition(
              patchInfo.after,
              path,
              getCursor(patchInfo.before, path, position),
            );
          try {
            selection.current = [
              move(element.selectionStart),
              move(element.selectionEnd),
            ];
          } catch {
            // The text was replaced as a whole (two peers created it at
            // once), so the old caret means nothing in it
          }
        }
        onStoreChange();
      };
      handle.on("change", onChange);
      return () => void handle.removeListener("change", onChange);
    },
    [handle, pathKey, textarea],
  );

  const written = useSyncExternalStore(
    subscribe,
    () => readText(handle.doc(), path) ?? "",
  );
  const text = typed ?? written;

  useLayoutEffect(() => {
    if (!selection.current) return;
    textarea.current?.setSelectionRange(...selection.current);
    selection.current = null;
  }, [text, textarea]);

  const forget = useCallback(() => {
    clearTimeout(unwritten.current?.timer);
    unwritten.current = undefined;
    setTyped(undefined);
  }, []);

  const write = useCallback(() => {
    if (!unwritten.current) return;
    const { text, hadText } = unwritten.current;
    forget();
    // Removed meanwhile, e.g. sent from another device
    if (hadText && readText(handle.doc(), path) === undefined) return;
    handle.change((d: T) => {
      let parent = d as Record<Prop, unknown>;
      for (const key of path.slice(0, -1)) {
        parent[key] ??= {};
        parent = parent[key] as Record<Prop, unknown>;
      }
      parent[path[path.length - 1]!] ??= "";
      updateText(d as Doc<T>, path, text);
    });
  }, [handle, pathKey, forget]);

  useEffect(() => {
    const onHide = () => {
      if (document.hidden) write();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      write();
    };
  }, [write]);

  const setText = useCallback(
    (next: string) => {
      const current = readText(handle.doc(), path);
      if (next === (current ?? "")) {
        forget();
        return;
      }
      const hadText = unwritten.current?.hadText ?? current !== undefined;
      clearTimeout(unwritten.current?.timer);
      unwritten.current = {
        text: next,
        hadText,
        timer: setTimeout(write, PAUSE_MS),
      };
      setTyped(next);
    },
    [handle, pathKey, forget, write],
  );

  return [text, setText];
}
