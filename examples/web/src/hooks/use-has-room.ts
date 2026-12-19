import { useLayoutEffect, useRef, useState } from "react"

// `@3xl` in the container queries
const WIDTH_REM = 48

/** Whether the element that gets `ref` has room for a pane next to the chat */
export function useHasRoom<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [hasRoom, setHasRoom] = useState(false)

  useLayoutEffect(() => {
    const el = ref.current!
    const measure = () => {
      const rem = parseFloat(
        getComputedStyle(document.documentElement).fontSize
      )
      setHasRoom(el.clientWidth >= WIDTH_REM * rem)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return { ref, hasRoom }
}
