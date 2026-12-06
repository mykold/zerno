import { forwardRef } from "react"
import { ScrollArea as ScrollAreaPrimitive } from "radix-ui"

import { ScrollBar } from "@/components/ui/scroll-area"
import { cn } from "cn"

export const VirtuosoScroller = forwardRef<
  HTMLDivElement,
  React.ComponentProps<"div">
>(function VirtuosoScroller({ className, children, ...props }, ref) {
  return (
    <ScrollAreaPrimitive.Root className={cn("relative min-h-0", className)}>
      <ScrollAreaPrimitive.Viewport
        ref={ref}
        {...props}
        className="size-full overscroll-contain rounded-[inherit] *:block! focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar />
    </ScrollAreaPrimitive.Root>
  )
})
