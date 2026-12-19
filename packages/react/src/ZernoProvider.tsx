import { createContext, useContext } from "react";
import type { Zerno } from "zerno-core";

export interface ZernoProviderProps {
  zerno: Zerno;
  children: React.ReactNode;
}

const ZernoContext = createContext<Zerno | null>(null);

export function ZernoProvider({
  zerno,
  children,
}: ZernoProviderProps): React.JSX.Element {
  return (
    <ZernoContext.Provider value={zerno}>{children}</ZernoContext.Provider>
  );
}

export function useZerno(): Zerno {
  const zerno = useContext(ZernoContext);
  if (zerno === null) {
    throw new Error("useZerno must be used within a ZernoProvider");
  }
  return zerno;
}
