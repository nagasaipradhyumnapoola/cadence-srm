"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, ExternalLink, LogOut, Search, UserRound } from "lucide-react";
import { Sun, Wordmark } from "@/components/brand";
import { CommandPalette } from "@/components/command-palette";
import { FocusPill } from "@/components/focus-timer";
import { useApp } from "@/components/providers";
import { Button } from "@/components/ui";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ASK_AREA, MENU_PAGES, NAV_AREAS, areaForPath, isOnPage } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** `allowGuest` lets people read a page before they have an account. */
export function AppShell({ children, allowGuest = false }: { children: React.ReactNode; allowGuest?: boolean }) {
  const pathname = usePathname();
  const { user, loadingAuth, unreadNotifications } = useApp();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const area = areaForPath(pathname);
  const section = area?.label.toLowerCase();

  // Windows and menus open outside this shell, so the page itself carries the colour too.
  useEffect(() => {
    if (section) document.documentElement.dataset.section = section;
    return () => {
      delete document.documentElement.dataset.section;
    };
  }, [section]);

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
      <main className="flex min-h-dvh flex-col items-center justify-center p-6 text-center">
        <Sun turning className="size-36" />
        <h1 className="mt-8 text-3xl sm:text-4xl">Sign in to Cadence</h1>
        <p className="mt-4 max-w-sm leading-relaxed text-muted-foreground">
          Your classes, tasks and meetings live here. The study library is open without an account.
        </p>
        <div className="mt-8 flex w-full max-w-xs flex-col gap-3">
          <Button size="lg" asChild>
            <Link href="/auth">Sign in or create account</Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/study">Browse the library</Link>
          </Button>
        </div>
      </main>
    );
  }

  return (
    <div data-section={section} className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[95] focus:rounded-full focus:bg-primary focus:px-5 focus:py-3 focus:text-primary-foreground">
        Skip to content
      </a>

      <header className="sticky top-0 z-40 bg-linear-to-b from-background from-70% to-transparent pb-2 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          <Link href="/today" aria-label="Cadence home" className="press flex h-11 shrink-0 items-center gap-2.5 rounded-full">
            <Sun className="size-10" />
            <Wordmark aria-hidden className="h-[1.4rem] md:hidden lg:block" />
          </Link>

          <nav aria-label="Main" className="mx-auto hidden items-center rounded-full border border-foreground/30 p-1 md:flex">
            {NAV_AREAS.map((a) => (
              <Link
                key={a.label}
                href={a.pages[0].href}
                aria-current={a === area ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center rounded-full px-4 text-sm font-medium transition-colors duration-200 lg:px-5",
                  a === area ? "bg-primary font-semibold text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {a.label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center md:ml-0">
            <FocusPill />
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search"
              aria-keyshortcuts="Control+K Meta+K"
              title="Search (Ctrl+K)"
              className="hidden md:inline-flex"
            >
              <Search className="size-5" />
            </Button>
            {user ? (
              <>
                <Button variant="ghost" size="icon" className="relative" asChild>
                  <Link href="/notifications" aria-label={unreadNotifications > 0 ? `Notifications, ${unreadNotifications} unread` : "Notifications"}>
                    <Bell className="size-5" />
                    {unreadNotifications > 0 && (
                      <span className="absolute top-0.5 right-0.5 min-w-5 rounded-full bg-primary px-1 font-semibold text-center text-xs leading-5 text-primary-foreground">
                        {unreadNotifications > 9 ? "9+" : unreadNotifications}
                      </span>
                    )}
                  </Link>
                </Button>
                <AccountMenu />
              </>
            ) : (
              !loadingAuth && (
                <Button size="sm" className="ml-1" asChild>
                  <Link href="/auth">Sign in</Link>
                </Button>
              )
            )}
          </div>
        </div>

        {area && area.pages.length > 1 && (
          <nav aria-label={area.label} className="no-scrollbar mx-auto flex max-w-6xl gap-[clamp(0.9rem,4.4vw,1.5rem)] overflow-x-auto px-5 sm:gap-8 sm:px-8">
            {area.pages.map((p) => {
              const active = isOnPage(pathname, p.href);
              return (
                <Link
                  key={p.href}
                  href={p.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-11 shrink-0 items-center border-b-2 font-medium transition-colors duration-200",
                    active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                  )}
                >
                  {p.label}
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      <main id="main" className="mx-auto w-full max-w-6xl px-5 pt-4 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:px-8 sm:pt-6 md:pb-16">
        {children}
      </main>

      <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 z-40 h-20 bg-linear-to-t from-background to-transparent md:hidden" />
      <div className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-w-md gap-2 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:hidden">
        <nav aria-label="Main" className="flex h-14 min-w-0 flex-1 items-center rounded-full border border-foreground/25 bg-(--page)/90 px-1 backdrop-blur-xl">
          {NAV_AREAS.filter((a) => a !== ASK_AREA).map((a) => (
            <Link
              key={a.label}
              href={a.pages[0].href}
              aria-current={a === area ? "page" : undefined}
              className={cn(
                "press flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-medium leading-none",
                a === area ? "bg-primary font-semibold text-primary-foreground" : "text-muted-foreground"
              )}
            >
              <a.icon className="size-5" />
              {a.label}
            </Link>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          aria-label="Search, add or ask"
          className="press flex size-14 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-black"
        >
          <Sun turning className="size-9" />
        </button>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}

function AccountMenu() {
  const router = useRouter();
  const { profile, signOut } = useApp();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Your account">
          <Avatar className="size-9">
            <AvatarFallback className="bg-(--violet) font-semibold text-black">
              {profile?.full_name?.trim()[0]?.toUpperCase() ?? <UserRound className="size-4" />}
            </AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-68">
        {profile && (
          <>
            <DropdownMenuLabel>
              <span className="block truncate text-lg font-semibold text-foreground">{profile.full_name || "Student"}</span>
              <span className="block truncate">@{profile.handle}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuGroup>
          {MENU_PAGES.filter((p) => p.href !== "/notifications").map((p) => (
            <DropdownMenuItem key={p.href} asChild>
              <Link href={p.href}>
                <p.icon /> {p.label}
              </Link>
            </DropdownMenuItem>
          ))}
          {profile && (
            <DropdownMenuItem asChild>
              <Link href={`/u/${profile.handle}`} target="_blank">
                <ExternalLink /> My booking page
              </Link>
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut().then(() => router.push("/"))}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
