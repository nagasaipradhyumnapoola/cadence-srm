"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, ExternalLink, LogOut, Moon, Search, Sun, UserRound } from "lucide-react";
import { useApp } from "@/components/providers";
import { CommandPalette } from "@/components/command-palette";
import { FocusPill } from "@/components/focus-timer";
import { MENU_PAGES, NAV_AREAS, areaForPath, isOnPage } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { Button, Logo } from "@/components/ui";

const ICON_BUTTON =
  "relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]";

/** `allowGuest` lets people read a page before they have an account. */
export function AppShell({ children, allowGuest = false }: { children: React.ReactNode; allowGuest?: boolean }) {
  const pathname = usePathname();
  const { user, profile, loadingAuth, unreadNotifications } = useApp();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const area = areaForPath(pathname);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      const typing = Boolean(el?.closest("input,textarea,select,[contenteditable=true]"));
      if ((e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey)) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!loadingAuth && !user && !allowGuest) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg)] p-6 text-center">
        <Logo />
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-[var(--text)]">Sign in to Cadence</h1>
        <p className="mt-2 max-w-sm text-sm text-[var(--text-muted)]">
          Your classes, tasks and meetings live here. The study library is open without an account.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/auth">
            <Button size="lg">Sign in or create account</Button>
          </Link>
          <Link href="/study">
            <Button size="lg" variant="outline">
              Browse the library
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[var(--bg)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[95] focus:rounded-lg focus:bg-[var(--surface)] focus:px-3 focus:py-2">
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)] pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-3 sm:px-6 lg:h-16 lg:px-8">
          <Link href="/today" aria-label="Cadence home" className="flex h-11 shrink-0 items-center gap-2 rounded-xl">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary)] font-mono-tabular text-sm font-black text-white dark:text-[#042f2e]">
              C.
            </span>
            <span className="text-sm font-extrabold tracking-tight text-[var(--text)] md:hidden lg:inline">Cadence</span>
          </Link>

          <nav aria-label="Main" className="mx-auto hidden items-center gap-1 md:flex">
            {NAV_AREAS.map((a) => (
              <Link
                key={a.label}
                href={a.pages[0].href}
                aria-current={a === area ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center gap-2 rounded-full px-3.5 text-sm font-semibold transition-colors lg:px-4",
                  a === area
                    ? "bg-[var(--primary-soft)] text-[var(--primary-ink)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                )}
              >
                <a.icon className="hidden h-4 w-4 lg:block" />
                {a.label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center md:ml-0">
            <FocusPill />
            <button type="button" onClick={() => setPaletteOpen(true)} aria-label="Search" aria-keyshortcuts="Control+K Meta+K" title="Search (Ctrl+K)" className={ICON_BUTTON}>
              <Search className="h-5 w-5" />
            </button>
            {user ? (
              <>
                <Link
                  href="/notifications"
                  aria-label={unreadNotifications > 0 ? `Notifications, ${unreadNotifications} unread` : "Notifications"}
                  className={ICON_BUTTON}
                >
                  <Bell className="h-5 w-5" />
                  {unreadNotifications > 0 && (
                    <span className="absolute right-1 top-1 min-w-4.5 rounded-full bg-[var(--danger)] px-1 text-center text-[11px] font-bold leading-4.5 text-white dark:text-black">
                      {unreadNotifications > 9 ? "9+" : unreadNotifications}
                    </span>
                  )}
                </Link>
                <AccountMenu />
              </>
            ) : (
              !loadingAuth && (
                <Link href="/auth" className="ml-1">
                  <Button size="sm">Sign in</Button>
                </Link>
              )
            )}
          </div>
        </div>

        {area && area.pages.length > 1 && (
          <nav aria-label={area.label} className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 [scrollbar-width:none] sm:px-5 md:justify-center lg:px-7">
            {area.pages.map((p) => {
              const active = isOnPage(pathname, p.href);
              return (
                <Link
                  key={p.href}
                  href={p.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-11 shrink-0 items-center border-b-2 px-3 text-sm font-semibold transition-colors",
                    active ? "border-[var(--primary)] text-[var(--text)]" : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                  )}
                >
                  {p.label}
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-5 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 md:pb-16 lg:px-8 lg:py-7">
        {children}
      </main>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-50 flex border-t border-[var(--border)] bg-[var(--surface)] pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {NAV_AREAS.map((a) => (
          <Link
            key={a.label}
            href={a.pages[0].href}
            aria-current={a === area ? "page" : undefined}
            className={cn(
              "flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold",
              a === area ? "text-[var(--primary-ink)]" : "text-[var(--text-muted)]"
            )}
          >
            <span className={cn("flex h-7 w-12 items-center justify-center rounded-full", a === area && "bg-[var(--primary-soft)]")}>
              <a.icon className="h-5 w-5" />
            </span>
            <span className="truncate">{a.label}</span>
          </Link>
        ))}
      </nav>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}

function AccountMenu() {
  const router = useRouter();
  const pathname = usePathname();
  const { profile, theme, toggleTheme, signOut } = useApp();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const row = "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-muted)]";

  return (
    <div ref={boxRef} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-label="Your account" aria-expanded={open} className={ICON_BUTTON}>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--primary-soft)] text-xs font-bold text-[var(--primary-ink)]">
          {profile?.full_name?.trim()[0]?.toUpperCase() ?? <UserRound className="h-4 w-4" />}
        </span>
      </button>
      {open && (
        <div className="absolute right-0 top-12 w-64 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl">
          {profile && (
            <div className="px-3 pb-2 pt-1.5">
              <p className="truncate text-sm font-bold text-[var(--text)]">{profile.full_name || "Student"}</p>
              <p className="truncate text-xs text-[var(--text-muted)]">@{profile.handle}</p>
            </div>
          )}
          {MENU_PAGES.filter((p) => p.href !== "/notifications").map((p) => (
            <Link key={p.href} href={p.href} className={row}>
              <p.icon className="h-4 w-4 text-[var(--text-muted)]" /> {p.label}
            </Link>
          ))}
          {profile && (
            <Link href={`/u/${profile.handle}`} target="_blank" className={row}>
              <ExternalLink className="h-4 w-4 text-[var(--text-muted)]" /> My booking page
            </Link>
          )}
          <button type="button" onClick={toggleTheme} className={row}>
            {theme === "dark" ? <Sun className="h-4 w-4 text-[var(--text-muted)]" /> : <Moon className="h-4 w-4 text-[var(--text-muted)]" />}
            {theme === "dark" ? "Light theme" : "Dark theme"}
          </button>
          <button type="button" onClick={() => void signOut().then(() => router.push("/"))} className={row}>
            <LogOut className="h-4 w-4 text-[var(--text-muted)]" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}
