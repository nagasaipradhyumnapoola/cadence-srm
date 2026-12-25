import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg)] px-4 text-center text-[var(--text)]">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--primary)] font-mono-tabular text-lg font-black text-white dark:text-[#042f2e]">
        404
      </div>
      <h1 className="mt-5 text-2xl font-extrabold tracking-tight sm:text-3xl">Page not found</h1>
      <p className="mt-2 max-w-md text-sm text-[var(--text-muted)]">
        That Cadence link doesn&apos;t exist or may have moved. Head back to scheduling or open your bookings hub.
      </p>
      <div className="mt-6 flex gap-3">
        <Link href="/">
          <Button variant="outline">
            <ArrowLeft className="h-4 w-4" /> Home
          </Button>
        </Link>
        <Link href="/scheduling">
          <Button>Open Scheduling</Button>
        </Link>
      </div>
    </div>
  );
}
