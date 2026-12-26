import * as React from "react"
import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-12 w-full min-w-0 px-4 text-base md:text-sm rounded-xl border border-transparent bg-foreground/[0.07] text-foreground transition-[border-color,background-color] outline-none placeholder:text-muted-foreground hover:bg-foreground/[0.09] focus-visible:border-primary/70 focus-visible:bg-foreground/[0.09] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  )
}

export { Input }
