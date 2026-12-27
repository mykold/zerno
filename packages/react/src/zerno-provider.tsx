import { createContext, useContext } from "react";
import type { Zerno } from "zerno-core";

export interface ZernoProviderProps {
  zerno: Zerno;
  children: React.ReactNode;
}

const ZernoContext = createContext<Zerno | null>(null);

/**
 * Gives `zerno` to all the hooks below it.
 *
 * @example
 * ```tsx
 * createRoot(document.getElementById("root")!).render(
 *   <ZernoProvider zerno={zerno}>
 *     <App />
 *   </ZernoProvider>,
 * );
 * ```
 */
export function ZernoProvider({
  zerno,
  children,
}: ZernoProviderProps): React.JSX.Element {
  return (
    <ZernoContext.Provider value={zerno}>{children}</ZernoContext.Provider>
  );
}

/**
 * The instance from the provider, to do something that is not a hook.
 *
 * @example
 * ```tsx
 * const zerno = useZerno();
 * const create = () => zerno.documents.create({ title: "Trip" });
 * ```
 */
export function useZerno(): Zerno {
  const zerno = useContext(ZernoContext);
  if (zerno === null) {
    throw new Error("useZerno must be used within a ZernoProvider");
  }
  return zerno;
}
