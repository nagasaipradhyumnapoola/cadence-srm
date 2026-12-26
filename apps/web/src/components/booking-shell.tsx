import Link from "next/link";
import { Sun, Wordmark } from "@/components/brand";

/** The frame around public booking pages, which people open without an account. */
export function BookingShell({ children }: { children: React.ReactNode }) {
  return (
    <div data-section="meet" className="mx-auto flex min-h-dvh max-w-5xl flex-col px-5 sm:px-8">
      <header className="flex h-20 items-center">
        <Link href="/" aria-label="Cadence home" className="flex h-11 items-center gap-2">
          <Sun className="size-10" />
          <Wordmark className="h-[1.4rem]" />
        </Link>
      </header>
      <main id="main" className="flex-1 pt-8 pb-24 sm:pt-16">
        {children}
      </main>
    </div>
  );
}
