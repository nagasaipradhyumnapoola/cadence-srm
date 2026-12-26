"use client";

import React, { useSyncExternalStore } from "react";
import { Skeleton } from "@/components/ui";

const never = () => () => {};

/**
 * Draws its content in the browser only. Pages are built once and served for days, so a page that prints
 * today's date would otherwise arrive showing the day it was built.
 */
export function InBrowser({ children }: { children: React.ReactNode }) {
  const ready = useSyncExternalStore(never, () => true, () => false);
  if (ready) return <>{children}</>;
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-40" />
    </div>
  );
}
