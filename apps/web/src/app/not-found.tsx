import Link from "next/link";
import { Sun } from "@/components/brand";
import { Button } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-end overflow-hidden px-5 text-center">
      <div className="flex flex-1 flex-col items-center justify-center py-16">
        <h1 className="text-6xl sm:text-8xl">This page has <em>set</em></h1>
        <p className="mt-5 max-w-sm leading-relaxed text-muted-foreground">The link is wrong, or what it pointed to was removed.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button size="lg" asChild>
            <Link href="/today">Open Today</Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/study">Browse the library</Link>
          </Button>
        </div>
      </div>
      <div aria-hidden className="h-44 w-full overflow-hidden border-t-2 border-foreground/25 sm:h-60">
        <Sun turning clay className="mx-auto -mt-52 size-80 sm:-mt-64 sm:size-104" />
      </div>
    </main>
  );
}
