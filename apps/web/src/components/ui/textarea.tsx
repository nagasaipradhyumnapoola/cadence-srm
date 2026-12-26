import * as React from "react"
import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-24 w-full px-4 py-3 text-base leading-relaxed md:text-sm rounded-xl border border-transparent bg-foreground/[0.07] text-foreground transition-[border-color,background-color] outline-none placeholder:text-muted-foreground hover:bg-foreground/[0.09] focus-visible:border-primary/70 focus-visible:bg-foreground/[0.09] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
