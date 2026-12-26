import Link from "next/link";
import { Sun, Wordmark } from "@/components/brand";

/** The frame around public booking pages, which people open without an account. */
export function BookingShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-4xl flex-col px-4 sm:px-6">
      <header className="flex h-20 items-center">
        <Link href="/" aria-label="Cadence home" className="flex h-11 items-center gap-2">
          <Sun className="size-10" />
          <Wordmark className="h-[1.4rem]" />
        </Link>
      </header>
      <main id="main" className="flex-1 pt-8 pb-16 sm:pt-14">
        {children}
      </main>
    </div>
  );
}
