"use client";

import React, { useState } from "react";
import { Sticker } from "@/components/poster";
import { Sun, Wordmark } from "@/components/brand";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, ArrowRight, ArrowLeft, CalendarDays } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button, Input } from "@/components/ui";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useApp } from "@/components/providers";

export default function AuthPage() {
  const router = useRouter();
  const { toast } = useApp();
  const supabase = createClient();

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() || email.split("@")[0] },
          },
        });
        if (err) {
          setError(err.message);
        } else if (data.session) {
          toast("Welcome to Cadence", "success", "Next, bring in your courses and timetable.");
          router.push("/connect");
        } else {
          toast("Account created", "info", "Check your email to confirm, then sign in.");
          setMode("signin");
        }
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (err) {
          setError(err.message);
        } else {
          toast("Signed in", "success");
          router.push("/today");
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid grid-cols-1 min-h-dvh lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-(--violet) lg:block">
        <Sun turning clay className="absolute top-1/2 -left-[22vw] size-[62vw] -translate-y-1/2" />
        <Sticker word="Cadence" color="green" className="absolute right-10 bottom-10 size-40">
          <CalendarDays className="size-12" />
        </Sticker>
      </div>

      <div className="flex min-w-0 flex-col px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-10 sm:px-10">
        <Link href="/" className="press flex h-11 items-center gap-2.5 self-start" aria-label="Cadence home">
          <Sun className="size-10 lg:hidden" />
          <Wordmark aria-hidden className="h-6" />
        </Link>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="text-[clamp(2.5rem,min(13vw,10dvh),4.5rem)]">{mode === "signin" ? <>Welcome <em>back</em></> : <>Join <em>Cadence</em></>}</h1>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            {mode === "signin" ? "Your day is the same on your phone, laptop and the web." : "Make an account, then bring in your timetable from SRM."}
          </p>

          <ToggleGroup
            type="single"
            aria-label="Sign in or create an account"
            value={mode}
            onValueChange={(next) => {
              if (!next) return;
              setMode(next as typeof mode);
              setError(null);
            }}
            className="mt-8 rounded-full border border-foreground/30 p-1"
          >
            <ToggleGroupItem value="signin" className="flex-1 border-transparent bg-transparent">Sign in</ToggleGroupItem>
            <ToggleGroupItem value="signup" className="flex-1 border-transparent bg-transparent">Create account</ToggleGroupItem>
          </ToggleGroup>

          <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-5">
            {mode === "signup" && (
              <div>
                <label htmlFor="full-name" className="mb-2 block text-sm text-muted-foreground">Full name</label>
                <Input id="full-name" required autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
            )}
            <div>
              <label htmlFor="email" className="mb-2 block text-sm text-muted-foreground">Email</label>
              <Input id="email" type="email" required autoComplete="email" placeholder="you@srmist.edu.in" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <label htmlFor="password" className="mb-2 block text-sm text-muted-foreground">
                {mode === "signup" ? "Password, 6 characters or more" : "Password"}
              </label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPw ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-13"
                />
                <Button variant="ghost" size="icon" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? "Hide password" : "Show password"} className="absolute top-0.5 right-1">
                  {showPw ? <EyeOff /> : <Eye />}
                </Button>
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded-xl bg-destructive/12 px-4 py-3 text-sm leading-relaxed text-destructive">
                {error}
              </p>
            )}

            <Button type="submit" size="lg" className="mt-1 w-full" disabled={busy}>
              {busy ? "One moment" : mode === "signin" ? "Sign in" : "Create account"}
            </Button>
          </form>
        </div>
      </div>
    </main>
  );
}
