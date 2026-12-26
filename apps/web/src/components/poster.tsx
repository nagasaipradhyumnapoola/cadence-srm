import React, { useId } from "react";
import { cn } from "@/lib/utils";

const STICKER = {
  green: "bg-(--green) text-(--ink-on-hue)",
  violet: "bg-(--violet) text-(--ink-on-hue)",
  white: "bg-white text-(--ink-on-hue)",
  section: "bg-primary text-primary-foreground",
};

/** A round flat badge with a word running around its edge and something in the middle. Decoration only. */
export function Sticker({ word, color = "section", className, children }: { word: string; color?: keyof typeof STICKER; className?: string; children?: React.ReactNode }) {
  const id = useId();
  const times = Math.max(2, Math.round(22 / (word.length + 3)));
  return (
    <span aria-hidden className={cn("relative inline-flex size-32 shrink-0 items-center justify-center rounded-full", STICKER[color], className)}>
      <svg viewBox="0 0 100 100" className="sun-turning absolute inset-0 size-full">
        <path id={id} d="M50 50m-37 0a37 37 0 1 1 74 0a37 37 0 1 1 -74 0" fill="none" />
        <text fill="currentColor" className="font-sans text-[10.5px] font-semibold uppercase">
          <textPath href={`#${id}`} textLength={228} lengthAdjust="spacing">
            {`${word} • `.repeat(times)}
          </textPath>
        </text>
      </svg>
      {children}
    </span>
  );
}

export interface Stat {
  label: string;
  value: React.ReactNode;
  /** A small slanted word after the number, like a unit. */
  unit?: string;
}

/** Figures under one thin line, each with a slanted label. */
export function Stats({ items, className }: { items: Stat[]; className?: string }) {
  return (
    <dl className={cn("flex border-t border-foreground/30", className)}>
      {items.map((s, i) => (
        <div key={s.label} className={cn("relative min-w-0 flex-1 pt-3", i > 0 && "pl-4 before:absolute before:top-0 before:left-0 before:h-6 before:w-px before:bg-foreground/30 sm:pl-6")}>
          <dt className="truncate text-sm font-light italic sm:text-base">{s.label}</dt>
          <dd className="num mt-1.5 text-[1.75rem] break-words sm:text-4xl">
            {s.value}
            {s.unit && <span className="ml-1.5 text-base font-light tracking-normal italic sm:text-lg">{s.unit}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A white sheet with a curved bite out of its top corner. The bite holds round buttons. */
export function Sheet({ corner, className, children }: { corner?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("sheet relative rounded-3xl p-6 sm:p-9", className)}>
      {corner && (
        <div className="absolute top-0 right-0 flex items-center gap-1 rounded-bl-3xl bg-(--page) pb-3 pl-3 text-white">
          <span aria-hidden className="absolute top-0 -left-9 size-9 bg-[radial-gradient(circle_at_0_100%,transparent_2.2rem,var(--page)_2.25rem)]" />
          <span aria-hidden className="absolute right-0 -bottom-9 size-9 bg-[radial-gradient(circle_at_0_100%,transparent_2.2rem,var(--page)_2.25rem)]" />
          {corner}
        </div>
      )}
      {children}
    </div>
  );
}

/** A loose arrow, as if drawn by hand. */
export function LooseArrow({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 60 110" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className={cn("h-28 w-auto shrink-0", className)}>
      <path d="M20 4c14 6 24 20 20 31-4 10-20 9-20-1 0-9 13-11 20-2 12 16 2 46-22 70" />
      <path d="M17 84l0 19 18-5" />
    </svg>
  );
}
