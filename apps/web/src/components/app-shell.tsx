"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Link2,
  CalendarClock,
  Users,
  Clock,
  CalendarDays,
  GraduationCap,
  Compass,
  Sparkles,
  Bell,
  Settings,
  Download,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  ExternalLink,
} from "lucide-react";
import { useApp } from "@/components/providers";
import { PipDock, PipAvatar } from "@/components/pip-pet";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui";

const NAV_ITEMS = [
  { href: "/scheduling", label: "Scheduling", icon: Link2 },
  { href: "/meetings", label: "Meetings", icon: CalendarClock },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/availability", label: "Availability", icon: Clock },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/academics", label: "Academics", icon: GraduationCap },
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/assistant", label: "AI Assistant", icon: Sparkles },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/settings", label: "Settings", icon: Settings },
];

const MOBILE_TABS = [
  { href: "/scheduling", label: "Schedule", icon: Link2 },
  { href: "/meetings", label: "Meetings", icon: CalendarClock },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/assistant", label: "Assistant", icon: Sparkles },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, profile, loadingAuth, theme, toggleTheme, unreadNotifications, signOut } = useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (!loadingAuth && !user) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg)] p-6 text-center">
        <PipAvatar mood="wave" size={88} />
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-[var(--text)]">Sign in to Cadence</h1>
        <p className="mt-2 max-w-md text-sm text-[var(--text-muted)]">
          Manage your booking links, meetings, contacts, academic-aware availability, and AI study companion.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/auth">
            <Button size="lg">Sign in or Create Account</Button>
          </Link>
          <Link href="/downloads">
            <Button size="lg" variant="outline">
              <Download className="h-4 w-4" />
              Get APK & Desktop Pet
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh bg-[var(--bg)]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)] lg:flex">
        <div className="flex items-center justify-between px-5 py-5">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary)] font-mono-tabular text-sm font-black text-white dark:text-[#042f2e]">
              C.
            </div>
            <div>
              <p className="text-sm font-extrabold tracking-tight text-[var(--text)]">Cadence</p>
              <p className="text-[10px] font-medium text-[var(--text-muted)]">SRMIST KTR</p>
            </div>
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="cursor-pointer rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 px-3 py-2" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-[var(--primary-soft)] font-semibold text-[var(--primary)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                )}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.href === "/notifications" && unreadNotifications > 0 && (
                  <span className="font-mono-tabular rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-bold text-white">
                    {unreadNotifications}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-[var(--border)] p-3">
          <Link
            href="/downloads"
            className="flex items-center justify-between rounded-xl bg-[var(--accent-soft)] px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:opacity-90"
          >
            <span className="flex items-center gap-2">
              <Download className="h-4 w-4" />
              APK & Desktop Pet
            </span>
            <span className="font-mono-tabular text-[10px]">.exe / .apk</span>
          </Link>

          {profile && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[var(--text)]">{profile.full_name || "Student"}</p>
                  <p className="truncate font-mono-tabular text-[10px] text-[var(--primary)]">@{profile.handle}</p>
                </div>
                <Link
                  href={`/u/${profile.handle}`}
                  target="_blank"
                  aria-label="Open public booking page"
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
              <button
                type="button"
                onClick={() => {
                  void signOut().then(() => router.push("/"));
                }}
                className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] py-1.5 text-[11px] font-semibold text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
              >
                <LogOut className="h-3 w-3" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Header */}
        <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 backdrop-blur lg:hidden">
          <Link href="/scheduling" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary)] font-mono-tabular text-xs font-black text-white dark:text-[#042f2e]">
              C.
            </div>
            <span className="text-sm font-extrabold tracking-tight text-[var(--text)]">Cadence</span>
          </Link>
          <div className="flex items-center gap-1">
            <Link
              href="/notifications"
              className="relative rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifications > 0 && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--accent)]" />
              )}
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="cursor-pointer rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-label="Open menu"
              className="cursor-pointer rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            >
              {drawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Mobile Drawer */}
        {drawerOpen && (
          <div className="border-b border-[var(--border)] bg-[var(--surface)] p-3 lg:hidden">
            <div className="grid grid-cols-2 gap-1.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-muted)]"
                  >
                    <Icon className="h-4 w-4 text-[var(--primary)]" />
                    {item.label}
                  </Link>
                );
              })}
              <Link
                href="/downloads"
                onClick={() => setDrawerOpen(false)}
                className="flex items-center gap-2 rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent)]"
              >
                <Download className="h-4 w-4" />
                APK & Pet .exe
              </Link>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-28 sm:px-6 lg:px-8 lg:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav (5 core tabs per spec) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-50 flex h-16 items-center justify-around border-t border-[var(--border)] bg-[var(--surface)]/95 px-2 backdrop-blur lg:hidden"
      >
        {MOBILE_TABS.map((tab) => {
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "flex min-w-[56px] flex-col items-center justify-center gap-1 rounded-xl py-1 text-[10px] font-semibold transition-colors",
                active ? "text-[var(--primary)]" : "text-[var(--text-muted)]"
              )}
            >
              <Icon className="h-5 w-5" />
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {/* Interactive Pip Companion */}
      <PipDock handle={profile?.handle} petName={profile?.pet_name || "Pip"} theme={profile?.pet_theme || "teal"} />
    </div>
  );
}
