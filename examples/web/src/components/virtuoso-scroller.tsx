import { forwardRef } from "react"
import { ScrollArea as ScrollAreaPrimitive } from "radix-ui"

import { ScrollBar } from "@/components/ui/scroll-area"
import { cn } from "cn"

/** A shadcn ScrollArea for react-virtuoso, which scrolls its viewport */
export const VirtuosoScroller = forwardRef<
  HTMLDivElement,
  React.ComponentProps<"div">
>(function VirtuosoScroller({ className, children, ...props }, ref) {
  return (
    <ScrollAreaPrimitive.Root className={cn("relative min-h-0", className)}>
      <ScrollAreaPrimitive.Viewport
        ref={ref}
        {...props}
        // Virtuoso sets `outline: none` inline, so focus shows as a ring
        className="size-full overscroll-contain rounded-[inherit] *:block! focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar />
    </ScrollAreaPrimitive.Root>
  )
})
