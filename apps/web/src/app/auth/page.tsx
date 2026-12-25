"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, ArrowRight, ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Input } from "@/components/ui";
import { PipAvatar } from "@/components/pip-pet";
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
          toast("Welcome to Cadence!", "success", "Your booking link & Pip companion are ready.");
          router.push("/scheduling");
        } else {
          toast("Account created!", "info", "Check your email to confirm, then sign in.");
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
          toast("Welcome back!", "success");
          router.push("/scheduling");
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg)] p-4">
      <div className="mb-6 w-full max-w-md">
        <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)]">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Cadence
        </Link>
      </div>

      <Card className="w-full max-w-md p-7 shadow-xl">
        <div className="flex flex-col items-center text-center">
          <PipAvatar mood={busy ? "thinking" : mode === "signup" ? "wave" : "happy"} size={68} />
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight">
            {mode === "signin" ? "Sign in to Cadence" : "Create your Cadence account"}
          </h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Shared production account for Web, Android APK & Windows Desktop Pet.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-2 rounded-xl bg-[var(--surface-muted)] p-1">
          <button
            type="button"
            onClick={() => { setMode("signin"); setError(null); }}
            className={`cursor-pointer rounded-lg py-2 text-xs font-bold transition-all ${
              mode === "signin" ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--text-muted)]"
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => { setMode("signup"); setError(null); }}
            className={`cursor-pointer rounded-lg py-2 text-xs font-bold transition-all ${
              mode === "signup" ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--text-muted)]"
            }`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          {mode === "signup" && (
            <div>
              <label htmlFor="full-name" className="mb-1.5 block text-xs font-semibold text-[var(--text)]">
                Full name *
              </label>
              <Input
                id="full-name"
                required
                autoComplete="name"
                placeholder="e.g. Pradhyumna Poola"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
          )}

          <div>
            <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-[var(--text)]">
              Email address *
            </label>
            <Input
              id="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@srmist.edu.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-xs font-semibold text-[var(--text)]">
              Password *
            </label>
            <div className="relative">
              <Input
                id="password"
                type={showPw ? "text" : "password"}
                required
                minLength={6}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPw((s) => !s)}
                aria-label={showPw ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-2.5 cursor-pointer text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? "Please wait..." : mode === "signin" ? "Sign in" : "Create account"}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
      </Card>
    </div>
  );
}
