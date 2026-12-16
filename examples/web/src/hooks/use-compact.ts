import { useEffect } from "react"
import { useZerno } from "zerno-react"

/** Makes the next start faster, while nobody looks at this one */
export function useCompact() {
  const zerno = useZerno()
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) zerno.compact().catch(console.error)
    }
    document.addEventListener("visibilitychange", onHide)
    return () => document.removeEventListener("visibilitychange", onHide)
  }, [zerno])
}
