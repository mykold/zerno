import { toast } from "sonner"

/** Runs a change that someone made, and tells them when it fails */
export async function runChange(
  what: string,
  change: () => Promise<unknown>
): Promise<void> {
  try {
    await change()
  } catch (e) {
    toast.error(`Could not ${what}`, { description: (e as Error).message })
  }
}
