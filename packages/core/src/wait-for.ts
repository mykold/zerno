import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";

/** Resolves with the first defined result of `check`, run now and on every keyhive change */
export function waitFor<T>(
  local: LocalKeyhive,
  check: () => Promise<T | undefined>,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    let isRunning = false;
    let isQueued = false;

    const stop = () => {
      unsubscribe();
      signal?.removeEventListener("abort", abort);
    };
    const abort = () => {
      stop();
      reject(signal!.reason);
    };
    const run = async () => {
      if (isRunning) {
        isQueued = true;
        return;
      }
      isRunning = true;
      try {
        do {
          isQueued = false;
          const value = await check();
          if (value !== undefined) {
            stop();
            resolve(value);
            return;
          }
        } while (isQueued);
      } catch (error) {
        stop();
        reject(error);
      }
      isRunning = false;
    };

    const unsubscribe = local.onChange(run);
    signal?.addEventListener("abort", abort);
    run();
  });
}
