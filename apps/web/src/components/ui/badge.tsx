import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

const badgeVariants = cva(
  "inline-flex min-h-6 w-fit shrink-0 items-center justify-center gap-1.5 rounded-full border border-transparent px-2.5 py-0.5 text-xs whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3.5",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        secondary: "bg-foreground/10 text-foreground",
        hue: "bg-[color-mix(in_oklab,var(--hue)_18%,transparent)] text-hue",
        success: "border-foreground/40 text-foreground before:size-1.5 before:rounded-full before:bg-(--success)",
        warning: "border-foreground/40 text-foreground before:size-1.5 before:rounded-full before:bg-(--warning)",
        destructive: "border-foreground/40 text-foreground before:size-1.5 before:rounded-full before:bg-destructive",
        outline: "border-foreground/40 text-foreground",
        unknown: "unknown-hatch border-dashed border-(--unknown)/50 text-muted-foreground",
      },
    },
    defaultVariants: {
      variant: "secondary",
    },
  }
)

function Badge({
  className,
  variant = "secondary",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
