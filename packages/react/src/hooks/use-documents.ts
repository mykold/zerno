import { useDocuments as automergeUseDocuments } from "@automerge/react/slim";
import type { UseDocumentsOptions } from "@automerge/react/slim";
import type { AutomergeUrl } from "zerno-core";

import { useProgressUpdates } from "./use-progress-updates.js";

/**
 * Batch version of `useDocument` — subscribes to a set of documents at
 * once, e.g. rendering a channel list from an array of channel urls.
 *
 * @example
 * ```tsx
 * const channels = useDocuments<Channel>(channelUrls); // Map<url, Doc<Channel>>
 * ```
 */
export function useDocuments<T>(
  ids: AutomergeUrl[],
  options?: UseDocumentsOptions,
) {
  useProgressUpdates(ids);

  return automergeUseDocuments<T>(ids, options);
}
