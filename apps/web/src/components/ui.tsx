"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { Stats, Sticker, type Stat } from "@/components/poster";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { NativeSelect } from "@/components/ui/native-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

/*
 * What pages import. The parts come from shadcn/ui in components/ui/. This file puts them together the way
 * Cadence uses them, so pages stay short and look alike.
 */

export { Button } from "@/components/ui/button";
export { Badge } from "@/components/ui/badge";
export { Card } from "@/components/ui/card";
export { Checkbox } from "@/components/ui/checkbox";
export { Input } from "@/components/ui/input";
export { NativeSelect as Select } from "@/components/ui/native-select";
export { Skeleton } from "@/components/ui/skeleton";
export { Switch } from "@/components/ui/switch";
export { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
export { Textarea } from "@/components/ui/textarea";

const WIDTH = { normal: "sm:max-w-lg", wide: "sm:max-w-3xl" };

/** A sheet from the bottom edge on phones, a window in the middle everywhere else. */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  size = "normal",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  size?: keyof typeof WIDTH;
}) {
  const wide = useMediaQuery("(min-width: 640px)");
  // Titles are often read from the item being shown, which is gone while the window closes.
  const last = useRef({ title, description, children });
  if (open) last.current = { title, description, children };
  const shown = last.current;
  const change = (next: boolean) => !next && onClose();

  if (wide)
    return (
      <Dialog open={open} onOpenChange={change}>
        <DialogContent className={WIDTH[size]} {...(shown.description ? {} : { "aria-describedby": undefined })}>
          <DialogHeader>
            <DialogTitle>{shown.title}</DialogTitle>
            {shown.description && <DialogDescription>{shown.description}</DialogDescription>}
          </DialogHeader>
          <div className="min-w-0">{shown.children}</div>
        </DialogContent>
      </Dialog>
    );

  return (
    <Drawer open={open} onOpenChange={change}>
      <DrawerContent {...(shown.description ? {} : { "aria-describedby": undefined })}>
        <DrawerHeader>
          <DrawerTitle>{shown.title}</DrawerTitle>
          {shown.description && <DrawerDescription>{shown.description}</DrawerDescription>}
        </DrawerHeader>
        <DrawerClose asChild>
          <Button variant="ghost" size="icon" aria-label="Close" className="absolute top-4 right-3">
            <X />
          </Button>
        </DrawerClose>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{shown.children}</div>
      </DrawerContent>
    </Drawer>
  );
}

/** One choice out of a few, as a row of pills that scrolls sideways when it does not fit. */
export function Chips<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: React.ReactNode }>;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      aria-label={label}
      value={value}
      onValueChange={(next) => next && onChange(next as T)}
      className={cn("no-scrollbar -mx-5 overflow-x-auto px-5 py-1 sm:mx-0 sm:flex-wrap sm:px-0", className)}
    >
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value}>
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: React.ReactNode; title: string; description: string; action?: React.ReactNode }) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia className="relative">
          <Sticker word="Cadence" className="size-36 [&>svg:last-child]:size-10">
            {icon}
          </Sticker>
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

/** "Booking links" is written with its last word slanted. Longer titles, such as subject names, stay plain. */
export function Title({ text }: { text: string }) {
  const words = text.split(" ");
  if (words.length !== 2) return text;
  return (
    <>
      {words[0]} <em>{words[1]}</em>
    </>
  );
}

export function PageHeader({ title, subtitle, actions, stats }: { title: string; subtitle?: string; actions?: React.ReactNode; stats?: Stat[] }) {
  const long = title.length > 26;
  return (
    <div className="mb-10 sm:mb-16">
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-6">
      <div className="min-w-0">
        <h1 className={cn("break-words", long ? "text-[2rem] sm:text-6xl" : "text-[clamp(2.625rem,13vw,6rem)]")}><Title text={title} /></h1>
        {subtitle && <p className="mt-4 max-w-xl text-pretty leading-relaxed sm:text-lg text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
    {stats && stats.length > 0 && <Stats items={stats} className="mt-8 sm:mt-10" />}
    </div>
  );
}

/** A titled part of a page. */
export function Section({
  title,
  count,
  href,
  action,
  className,
  children,
}: {
  title: string;
  count?: number;
  /** Where "See all" goes. */
  href?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={className}>
      <div className="mb-4 flex min-h-11 items-center justify-between gap-4">
        <h2 className="min-w-0 text-[1.75rem] break-words sm:text-4xl">
          {title}
          {count !== undefined && <span className="ml-2.5 font-sans text-base font-light italic">{count}</span>}
        </h2>
        {href && (
          <Link href={href} aria-label={`See all: ${title}`} className="flex h-11 shrink-0 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            See all
          </Link>
        )}
        {action}
      </div>
      {children}
    </section>
  );
}

/** Rows inside one card, with a thin line between them. */
export function List({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("divide-y divide-foreground/[0.06] overflow-hidden rounded-2xl bg-card", className)} {...props} />;
}
