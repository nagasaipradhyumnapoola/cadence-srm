"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, CalendarDays, ChevronsDown } from "lucide-react";
import type { DerivedClassSession } from "@cadence/shared";
import { Sun, Wordmark } from "@/components/brand";
import { LooseArrow, Stats, Sticker } from "@/components/poster";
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
    { value: library?.info.files, label: "Papers and notes" },
    { value: library?.info.subjects, label: "Subjects" },
    { value: live?.database?.verified_events, label: "Events near KTR" },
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
            <Button variant="ghost" className="hidden bg-background text-foreground sm:inline-flex" asChild>
              <Link href="/study">Library</Link>
            </Button>
            <Button variant="ghost" className="hidden bg-background text-foreground sm:inline-flex" asChild>
              <Link href="/downloads">Get the apps</Link>
            </Button>
            <Button variant="outline" className="bg-background hover:bg-muted" asChild>
              <Link href={start}>{user ? "Open" : "Sign in"}</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden pt-20">
          <div className="mx-auto grid max-w-7xl grid-cols-1 px-5 sm:px-8 lg:min-h-[calc(100svh-8.5rem)] lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:grid-rows-[1fr_auto] lg:gap-x-12">
            <div aria-hidden className="relative h-[17rem] sm:h-[26rem] lg:order-2 lg:h-auto">
              <Sun turning clay className="absolute top-1/2 left-1/2 size-[19rem] -translate-1/2 sm:size-[28rem] lg:left-0 lg:size-[min(46rem,105svh)] lg:translate-x-0 lg:-translate-y-1/2" />
              <Sticker word="Day order" color="violet" className="absolute right-0 bottom-0 hidden lg:inline-flex lg:size-40">
                <span className="num text-5xl">{live?.day_order ?? <CalendarDays className="size-12" />}</span>
              </Sticker>
            </div>
            <div className="relative self-center pt-4 lg:py-6">
              <h1 className="text-[clamp(3.25rem,15.5vw,8.25rem)] leading-[0.92] lg:text-[clamp(4rem,min(9vw,17svh),8.5rem)]">
                Your day at <em>SRM,</em> in order
              </h1>
              <p className="mt-6 max-w-md text-lg leading-relaxed text-pretty text-muted-foreground">
                Classes, exam dates, past papers, notes and tasks for SRMIST Kattankulathur students.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button size="lg" asChild>
                  <Link href={start}>{user ? "Open Cadence" : "Get started"}</Link>
                </Button>
                <Button size="lg" variant="outline" asChild>
                  <Link href="/study">Browse the library</Link>
                </Button>
              </div>
            </div>
            <div className="mt-12 min-h-20 lg:order-3 lg:col-span-2 lg:mt-0">
              {facts.length > 0 && <Stats items={facts.map((f) => ({ label: f.label, value: <NumberTicker value={f.value} /> }))} />}
            </div>
          </div>

          <div className="mx-auto flex max-w-sm items-end justify-between px-5 pt-8 pb-20 lg:hidden">
            <Sticker word="Study" color="green">
              <BookOpen className="size-11" />
            </Sticker>
            <LooseArrow className="translate-y-9" />
            <Sticker word="Day order" color="violet">
              <span className="num text-5xl">{live?.day_order ?? <CalendarDays className="size-11" />}</span>
            </Sticker>
          </div>
          <div className="hidden h-14 lg:block" />
          <a href="#more" aria-label="See what it does" className="absolute bottom-0 left-1/2 flex h-14 w-56 -translate-x-1/2 items-end justify-center text-black">
            <svg aria-hidden viewBox="0 0 224 56" className="absolute inset-0 size-full">
              <path fill="#fff" d="M0 56C48 56 58 6 112 6s64 50 112 50z" />
            </svg>
            <ChevronsDown aria-hidden className="relative mb-2.5 size-6" />
          </a>
        </section>

        <div id="more" className="sheet scroll-mt-0 rounded-b-[2.5rem] sm:rounded-b-[4rem]">
        <div className="mx-auto flex max-w-7xl flex-col gap-16 px-5 py-14 sm:gap-24 sm:px-8 sm:py-24">
          <Feature title={<>See the <em>whole</em> day at once</>} text="Each class sits where the sun will be when it starts. Cadence knows the day order, your batch and your room.">
            <div className="night rounded-3xl bg-background px-4 pt-10 pb-12 text-foreground sm:px-10 sm:pt-14 sm:pb-16">
            <DayArc classes={EXAMPLE_DAY} now={EXAMPLE_NOW}>
              <p className="text-sm text-muted-foreground">Ends in 35 min</p>
              <p className="mt-1 font-display text-xl font-bold sm:text-2xl">Database Management Systems</p>
            </DayArc>
            </div>
          </Feature>

          <Feature flip title={<>One person adds the exam, the <em>whole class</em> has it</>} text="Your class rep enters each internal exam once. It lands in every classmate's calendar with the room and the syllabus.">
            <div className="night grid grid-cols-2 gap-3 text-foreground">
              <ExamPicture days={4} subject="Operating Systems" detail="CT2, Mon, 10 Aug" className="lit col-span-2" />
              <ExamPicture days={6} subject="Artificial Intelligence" detail="CT2, Wed, 12 Aug" className="tint" />
              <ExamPicture days={9} subject="Design and Analysis of Algorithms" detail="CT2, Sat, 15 Aug" className="tint" />
            </div>
          </Feature>

          <Feature title={<>Ask, and it <em>looks it up</em></>} text="Cadence reads your timetable, the SRM calendar, the library and the web, then shows where the answer came from.">
            <ul className="flex flex-col items-end gap-3">
              {["When are the semester results coming?", "How many classes can I miss?", "Find DBMS unit 3 notes"].map((q, i) => (
                <li key={q} data-section={["ask", "today", "meet"][i]}>
                  <Link href={`/assistant?q=${encodeURIComponent(q)}`} className="press block rounded-3xl rounded-br-md bg-primary px-6 py-4 text-primary-foreground sm:text-lg">
                    {q}
                  </Link>
                </li>
              ))}
            </ul>
          </Feature>
        </div>
        </div>

        {library && (
          <section aria-label="Subjects in the library" className="py-12 sm:py-16">
            <Marquee pauseOnHover repeat={2} className="[--duration:90s] [--gap:3rem]">
              {library.subjects.filter((s) => s.name.length < 34).slice(0, 24).map((s) => (
                <Link key={s.slug} href={`/study?subject=${s.slug}`} style={hue(s.name)} className="flex min-h-11 items-center font-display text-4xl font-bold tracking-tight whitespace-nowrap text-hue sm:text-6xl">
                  {s.name}
                </Link>
              ))}
            </Marquee>
          </section>
        )}
      </main>

      <footer className="mx-auto max-w-7xl px-5 pt-10 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-8 sm:pt-16">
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

function Feature({ title, text, flip = false, children }: { title: React.ReactNode; text: string; flip?: boolean; children: React.ReactNode }) {
  return (
    <section className="grid grid-cols-1 items-center gap-10 md:grid-cols-2 md:gap-16">
      <div className={cn(flip && "md:order-2")}>
        <h2 className="text-4xl sm:text-5xl">{title}</h2>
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
