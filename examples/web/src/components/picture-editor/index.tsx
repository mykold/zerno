import { lazy, Suspense, useEffect } from "react"
import { toast } from "sonner"

import { ErrorBoundary } from "@/components/error-boundary"
import type { PictureEditorProps } from "./picture-editor"

const LazyEditor = lazy(() => import("./picture-editor"))

export function PictureEditor(props: PictureEditorProps) {
  return (
    <ErrorBoundary fallback={() => <NotLoaded onClose={props.onClose} />}>
      <Suspense fallback={<div className="fixed inset-0 z-50 bg-black/80" />}>
        <LazyEditor {...props} />
      </Suspense>
    </ErrorBoundary>
  )
}

function NotLoaded({ onClose }: Pick<PictureEditorProps, "onClose">) {
  useEffect(() => {
    toast.error("The editor could not load")
    onClose()
  })
  return null
}
