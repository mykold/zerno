import { useEffect, useRef, useState } from "react"

const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files")
const isDialogOpen = () => !!document.querySelector("[role=dialog]")

/** Files dropped or pasted anywhere in the window */
export function useDroppedFiles(onFiles: (files: File[]) => void) {
  const [isDragging, setIsDragging] = useState(false)
  const onFilesRef = useRef(onFiles)
  useEffect(() => {
    onFilesRef.current = onFiles
  })

  useEffect(() => {
    // Entering a child fires before leaving its parent
    let depth = 0
    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e) || isDialogOpen()) return
      depth++
      setIsDragging(true)
    }
    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e) || depth === 0) return
      depth--
      if (depth === 0) setIsDragging(false)
    }
    // Without it the browser leaves the app and opens the file
    const onDragOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setIsDragging(false)
      if (!isDialogOpen()) onFilesRef.current([...e.dataTransfer!.files])
    }
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.length === 0 || isDialogOpen()) return
      // Text copied from an office app comes with a picture of itself
      if (e.clipboardData!.getData("text/plain")) return
      e.preventDefault()
      onFilesRef.current(files)
    }
    window.addEventListener("dragenter", onDragEnter)
    window.addEventListener("dragleave", onDragLeave)
    window.addEventListener("dragover", onDragOver)
    window.addEventListener("drop", onDrop)
    window.addEventListener("paste", onPaste)
    return () => {
      window.removeEventListener("dragenter", onDragEnter)
      window.removeEventListener("dragleave", onDragLeave)
      window.removeEventListener("dragover", onDragOver)
      window.removeEventListener("drop", onDrop)
      window.removeEventListener("paste", onPaste)
    }
  }, [])

  return isDragging
}
