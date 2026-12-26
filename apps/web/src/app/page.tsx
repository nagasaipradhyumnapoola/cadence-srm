"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import type { DerivedClassSession } from "@cadence/shared";
import { Sun, Wordmark } from "@/components/brand";
import { DayArc } from "@/components/day-arc";
import { useApp } from "@/components/providers";
import { Button } from "@/components/ui";
import { Marquee } from "@/components/ui/marquee";
import { NumberTicker } from "@/components/ui/number-ticker";
import { hue } from "@/lib/hue";
import type { LibrarySubjectSummary } from "@/lib/study-library-types";
import { cn } from "@/lib/utils";

interface Live {
  day_order: number | null;
  today_status: string;
  database?: { verified_events: number };
}

interface Library {
  subjects: LibrarySubjectSummary[];
  info: { files: number; subjects: number };
}

/** An example day for the picture of the arc. */
const EXAMPLE_NOW = Date.parse("2026-08-04T10:40:00+05:30");
const EXAMPLE_DAY = [
  ["08:00", "08:50", "Probability and Queueing Theory"],
  ["08:50", "09:40", "Design and Analysis of Algorithms"],
  ["10:25", "11:15", "Database Management Systems"],
  ["11:15", "12:05", "Artificial Intelligence"],
  ["13:25", "15:05", "Operating Systems"],
].map(([from, to, course_title]) => ({ starts_at: `2026-08-04T${from}:00+05:30`, ends_at: `2026-08-04T${to}:00+05:30`, course_title })) as DerivedClassSession[];

export default function LandingPage() {
  const { user } = useApp();
  const [live, setLive] = useState<Live | null>(null);
  const [library, setLibrary] = useState<Library | null>(null);
  const start = user ? "/today" : "/auth";

  useEffect(() => {
    const read = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    void read("/api/v1/health").then(setLive);
    void read("/api/v1/library").then((d) => d?.info && setLibrary(d));
  }, []);

  const facts = [
    { value: live?.day_order, label: "is today's day order" },
    { value: library?.info.files, label: "papers and notes" },
    { value: library?.info.subjects, label: "subjects" },
    { value: live?.database?.verified_events, label: "events around KTR" },
  ].filter((f): f is { value: number; label: string } => Boolean(f.value));

  return (
    <div className="min-h-dvh overflow-x-clip">
      <header className="absolute inset-x-0 top-0 z-20 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-3 px-5 sm:px-8">
          <Link href="/" aria-label="Cadence" className="flex h-11 items-center gap-2.5">
            <Sun className="size-11" />
            <Wordmark aria-hidden className="h-6" />
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1">
            <Button variant="ghost" className="hidden text-foreground sm:inline-flex" asChild>
              <Link href="/study">Library</Link>
            </Button>
            <Button variant="ghost" className="hidden text-foreground sm:inline-flex" asChild>
              <Link href="/downloads">Get the apps</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={start}>{user ? "Open" : "Sign in"}</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative flex min-h-[max(38rem,100svh)] flex-col overflow-hidden">
          {/* The sun comes up behind the page. */}
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-3/4 bg-[radial-gradient(60%_70%_at_50%_100%,color-mix(in_oklab,var(--primary)_22%,transparent),transparent)]" />
          <Sun turning className="absolute left-1/2 top-[max(31.5rem,calc(17svh+24rem))] size-[max(44rem,min(92vw,64rem))] -translate-x-1/2" />
          <div className="relative mx-auto flex w-full max-w-5xl flex-col items-center px-5 pt-32 text-center sm:px-8 sm:pt-[17svh]">
            <h1 className="max-w-[13ch] text-[clamp(2.5rem,7.6vw,6rem)] leading-none">Your day at SRM, in order</h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-pretty text-muted-foreground">
              Classes, exam dates, past papers, notes and tasks for SRMIST Kattankulathur students.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button size="lg" asChild>
                <Link href={start}>{user ? "Open Cadence" : "Get started"}</Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/study">Browse the library</Link>
              </Button>
            </div>
          </div>
        </section>

        {facts.length > 0 && (
          <section aria-label="Cadence right now" className="relative bg-background">
            <dl className="mx-auto grid max-w-7xl grid-cols-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
              {facts.map((f, i) => (
                <div key={f.label} className={cn("flex flex-col-reverse justify-end px-5 py-8 sm:px-8 sm:py-12", i % 2 === 1 && "border-l border-foreground/[0.07]", i === 2 && "lg:border-l", i > 1 && "border-t border-foreground/[0.07] lg:border-t-0")}>
                  <dt className="mt-2 text-sm text-muted-foreground">{f.label}</dt>
                  <dd className="num text-4xl sm:text-6xl">
                    <NumberTicker value={f.value} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <div className="mx-auto flex max-w-7xl flex-col gap-24 px-5 py-24 sm:gap-36 sm:px-8 sm:py-36">
          <Feature title="See the whole day at once" text="Each class sits where the sun will be when it starts. Cadence knows the day order, your batch and your room.">
            <DayArc classes={EXAMPLE_DAY} now={EXAMPLE_NOW}>
              <p className="text-sm text-muted-foreground">Ends in 35 min</p>
              <p className="mt-1 font-display text-xl font-bold sm:text-2xl">Database Management Systems</p>
            </DayArc>
          </Feature>

          <Feature flip title="One person adds the exam, the whole class has it" text="Your class rep enters each internal exam once. It lands in every classmate's calendar with the room and the syllabus.">
            <div className="grid grid-cols-2 gap-3">
              <ExamPicture days={4} subject="Operating Systems" detail="CT2, Mon, 10 Aug" className="lit col-span-2" />
              <ExamPicture days={6} subject="Artificial Intelligence" detail="CT2, Wed, 12 Aug" className="tint" />
              <ExamPicture days={9} subject="Design and Analysis of Algorithms" detail="CT2, Sat, 15 Aug" className="tint" />
            </div>
          </Feature>

          <Feature title="Ask, and it looks it up" text="Cadence reads your timetable, the SRM calendar, the library and the web, then shows where the answer came from.">
            <ul className="flex flex-col items-end gap-3">
              {["When are the semester results coming?", "How many classes can I miss?", "Find DBMS unit 3 notes"].map((q) => (
                <li key={q}>
                  <Link href={`/assistant?q=${encodeURIComponent(q)}`} className="press block rounded-3xl rounded-br-md bg-primary px-6 py-4 text-primary-foreground sm:text-lg">
                    {q}
                  </Link>
                </li>
              ))}
            </ul>
          </Feature>
        </div>

        {library && (
          <section aria-label="Subjects in the library" className="border-y border-border py-6">
            <Marquee pauseOnHover repeat={2} className="[--duration:90s] [--gap:3rem]">
              {library.subjects.filter((s) => s.name.length < 34).slice(0, 24).map((s) => (
                <Link key={s.slug} href={`/study?subject=${s.slug}`} style={hue(s.name)} className="flex min-h-11 items-center font-display text-3xl font-bold whitespace-nowrap text-hue sm:text-5xl">
                  {s.name}
                </Link>
              ))}
            </Marquee>
          </section>
        )}
      </main>

      <footer className="mx-auto max-w-7xl px-5 pt-20 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-8 sm:pt-32">
        <Wordmark className="h-auto w-full" />
        <div className="mt-10 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 text-sm text-muted-foreground">
          <p>Not an official SRMIST site.</p>
          <nav aria-label="More" className="-mx-3 flex flex-wrap">
            {[["Library", "/study"], ["Android and Windows", "/downloads"], ["Sign in", "/auth"]].map(([label, href]) => (
              <Link key={href} href={href} className="flex min-h-11 items-center px-3 hover:text-foreground">
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}

function Feature({ title, text, flip = false, children }: { title: string; text: string; flip?: boolean; children: React.ReactNode }) {
  return (
    <section className="grid grid-cols-1 items-center gap-10 md:grid-cols-2 md:gap-16">
      <div className={cn(flip && "md:order-2")}>
        <h2 className="text-3xl sm:text-4xl lg:text-5xl">{title}</h2>
        <p className="mt-5 max-w-md text-lg leading-relaxed text-muted-foreground">{text}</p>
      </div>
      <div>{children}</div>
    </section>
  );
}

function ExamPicture({ days, subject, detail, className }: { days: number; subject: string; detail: string; className: string }) {
  return (
    <div style={hue(subject)} className={cn("flex flex-col rounded-2xl border p-5", className)}>
      <p>
        <span className={cn("num", className.includes("lit") ? "text-7xl" : "text-5xl text-hue")}>{days}</span> <span className="text-sm">days</span>
      </p>
      <p className="mt-5 font-display text-xl leading-tight font-bold">{subject}</p>
      <p className="mt-1.5 text-sm text-muted-foreground">{detail}</p>
    </div>
  );
}
