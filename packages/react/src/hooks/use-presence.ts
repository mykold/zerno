import { useCallback, useEffect, useRef, useState } from "react";
import type { Presence, PresenceOptions } from "zerno-core";

import { useZerno } from "../zerno-provider.js";

const NOBODY: string[] = [];

export interface UsePresenceOptions<State> extends Omit<
  PresenceOptions<State>,
  "onChange"
> {
  /** Where you share and hear, nothing happens there while it is unknown */
  address: string | undefined;
  /** Where else you only hear */
  others?: string[];
}

/**
 * Who is here and what they are doing, by device, and a function that shares
 * what you do: `undefined` when you are gone. Without it you only listen.
 * `read` has to stay the same function.
 *
 * @example
 * ```tsx
 * const [typing, share] = usePresence({ address, repeatMs: 3000, read });
 * useEffect(() => share(isTyping || undefined), [share, isTyping]);
 * ```
 */
export function usePresence<State>(
  options: UsePresenceOptions<State>,
): [Map<string, State>, Presence<State>["share"]] {
  const { address, others = NOBODY, key, repeatMs, read } = options;
  const zerno = useZerno();
  const [heard, setHeard] = useState(new Map<string, State>());
  const presence = useRef<Presence<State>>(undefined);
  const mine = useRef<State>(undefined);

  useEffect(() => {
    const opened = zerno.signals.presence<State>({
      key,
      repeatMs,
      read,
      onChange: setHeard,
    });
    presence.current = opened;
    opened.share(mine.current);
    const onHide = () => opened.share(undefined);
    const onShow = () => opened.share(mine.current);
    addEventListener("pagehide", onHide);
    addEventListener("pageshow", onShow);
    return () => {
      removeEventListener("pagehide", onHide);
      removeEventListener("pageshow", onShow);
      opened.close();
    };
  }, [zerno, key, repeatMs, read]);

  // After the one above, which makes a new one to join
  useEffect(() => {
    presence.current?.join(address, others);
  }, [address, others, zerno, key, repeatMs, read]);

  const share = useCallback((state: State | undefined, isUrgent?: boolean) => {
    mine.current = state;
    presence.current?.share(state, isUrgent);
  }, []);
  return [heard, share];
}
