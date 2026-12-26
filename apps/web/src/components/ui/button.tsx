import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border border-transparent text-sm font-semibold whitespace-nowrap transition-[background-color,border-color,color,opacity,transform] duration-200 ease-(--ease-out) select-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-']):not([class*='h-'])]:size-4",
  {
    variants: {
      variant: {
        default: "sunlit font-semibold text-primary-foreground hover:brightness-108",
        outline: "border-foreground/40 text-foreground hover:border-foreground hover:bg-foreground/[0.08] aria-expanded:border-foreground",
        secondary: "bg-secondary text-secondary-foreground hover:bg-(--primary-soft)",
        ghost: "text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        destructive: "bg-destructive font-semibold text-primary-foreground hover:bg-destructive/85",
        hue: "bg-hue font-bold text-ink hover:brightness-110",
        link: "text-foreground underline underline-offset-4",
      },
      size: {
        default: "h-11 gap-2 px-5",
        sm: "h-10 gap-1.5 px-4 text-[0.8125rem]",
        lg: "h-13 gap-2.5 px-7 text-base",
        icon: "size-11",
        "icon-sm": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  type,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : (type ?? "button")}
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
