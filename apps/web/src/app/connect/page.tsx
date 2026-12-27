"use client";

import React, { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { SrmConnect } from "@/components/srm-connect";
import { SrmPaste } from "@/components/srm-paste";
import { PageHeader } from "@/components/ui";

export default function ConnectPage() {
  const [open, setOpen] = useState(false);
  const other = useRef<HTMLDetailsElement>(null);
  return (
    <AppShell>
      <PageHeader title="Connect SRM" subtitle="Sign in once. Your classes, attendance and marks fill in by themselves." />
      <SrmConnect
        onPaste={() => {
          setOpen(true);
          requestAnimationFrame(() => other.current?.scrollIntoView({ block: "start" }));
        }}
      />
      <details ref={other} open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group mt-6 scroll-mt-24">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-2xl border border-border px-5 py-3 [&::-webkit-details-marker]:hidden">
          <span>
            <span className="block">Exam timetable and results</span>
            <span className="block text-sm text-muted-foreground">SRM&apos;s Student Portal does not allow apps to read it, so copy those pages yourself.</span>
          </span>
          <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mt-4">{open && <SrmPaste />}</div>
      </details>
    </AppShell>
  );
}
