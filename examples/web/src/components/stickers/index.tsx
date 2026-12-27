import { lazy, Suspense } from "react"

import { ErrorBoundary } from "@/components/error-boundary"
import type { StickerPickerProps } from "./sticker-picker"

export type { PickSticker } from "./sticker-picker"

const LazyPicker = lazy(() => import("./sticker-picker"))

export function StickerPicker(props: StickerPickerProps) {
  return (
    <ErrorBoundary
      fallback={() => (
        <p className="grid h-84 w-72 place-items-center text-sm text-muted-foreground">
          Stickers could not load
        </p>
      )}
    >
      <Suspense fallback={<div className="h-84 w-72" />}>
        <LazyPicker {...props} />
      </Suspense>
    </ErrorBoundary>
  )
}
