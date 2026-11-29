import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import type { ZernoContact } from "@/service"

/** What you wrote down about this identifier */
export function useContact(id: string): ZernoContact | undefined {
  const { workspace } = useAppContext()
  return useDocSelector(workspace, (d) => d.contacts?.[id])
}
