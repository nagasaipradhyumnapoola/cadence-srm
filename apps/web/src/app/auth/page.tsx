"use client";

import React, { useEffect, useState } from "react";
import { Sticker } from "@/components/poster";
import { Sun, Wordmark } from "@/components/brand";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, ArrowRight, ArrowLeft, CalendarDays } from "lucide-react";
import { createClient, createEmailLinkClient } from "@/lib/supabase/client";
import { Button, Input } from "@/components/ui";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useApp } from "@/components/providers";

/** A link from an email, before the person says it is theirs. */
interface EmailLink {
  email: string;
  reset: boolean;
  tokens: { access_token: string; refresh_token: string };
  /** Who is signed in here already, when that is someone else. */
  instead: string | null;
}

type Mode = "signin" | "signup" | "forgot" | "newpass";

/** Emails always lead back to the site they were asked from. */
const backHere = () => `${window.location.origin}/auth`;

function plain(err: { code?: string; message: string }): string {
  switch (err.code) {
    case "invalid_credentials":
      return "Wrong email or password.";
    case "email_not_confirmed":
      return "Confirm your email first. Open the link we sent you.";
    case "user_already_exists":
      return "This email already has an account. Sign in instead.";
    case "same_password":
      return "That is your old password. Choose a new one.";
    case "over_email_send_rate_limit":
      return "Too many emails were sent just now. Try again in an hour.";
    case "email_address_not_authorized":
      return "We cannot send email to this address yet.";
    default:
      return err.message;
  }
}

export default function AuthPage() {
  const router = useRouter();
  const { toast } = useApp();
  const supabase = createClient();

  const [mode, setMode] = useState<Mode>("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [link, setLink] = useState<EmailLink | null>(null);

  // Someone came back from a link in an email.
  useEffect(() => {
    const found = new URLSearchParams(window.location.hash.slice(1));
    const access_token = found.get("access_token");
    const refresh_token = found.get("refresh_token");
    const refused = found.has("error_code") || found.has("error_description");
    if (!refused && (!access_token || !refresh_token)) return;
    // The link signs people in, so it must not stay in the address or the history.
    window.history.replaceState(null, "", "/auth");
    const tooOld = "This link was already used or is too old. Sign in, or ask for a new one.";
    if (refused) {
      setError(tooOld);
      return;
    }
    void (async () => {
      // Anyone can send a link to their own account. So it says whose it is, and nothing happens before a yes.
      const { data } = await createEmailLinkClient().auth.getUser(access_token!);
      if (!data.user?.email) return setError(tooOld);
      const { data: here } = await createClient().auth.getSession();
      const other = here.session?.user;
      setLink({
        email: data.user.email,
        reset: found.get("type") === "recovery",
        tokens: { access_token: access_token!, refresh_token: refresh_token! },
        instead: other && other.id !== data.user.id ? (other.email ?? "another account") : null,
      });
    })();
  }, []);

  async function useLink() {
    if (!link) return;
    setBusy(true);
    const { error: err } = await supabase.auth.setSession(link.tokens);
    setBusy(false);
    setLink(null);
    if (err) setError(plain(err));
    else if (link.reset) setMode("newpass");
    else {
      toast("Email confirmed", "success", "Next, bring in your courses and timetable.");
      router.push("/connect");
    }
  }

  async function sendAgain() {
    setBusy(true);
    const { error: err } = await createEmailLinkClient().auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: backHere() } });
    setBusy(false);
    setUnconfirmed(false);
    setError(err ? plain(err) : null);
    if (!err) toast("Link sent", "success", "Open it on any phone or computer.");
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setUnconfirmed(false);
    setBusy(true);
    try {
      if (mode === "forgot") {
        const { error: err } = await createEmailLinkClient().auth.resetPasswordForEmail(email.trim(), { redirectTo: backHere() });
        if (err) setError(plain(err));
        else {
          toast("Check your email", "info", "If this address has an account, a link is on its way.");
          setMode("signin");
        }
      } else if (mode === "newpass") {
        const { error: err } = await supabase.auth.updateUser({ password });
        if (err) setError(plain(err));
        else {
          toast("Password changed", "success");
          router.push("/today");
        }
      } else if (mode === "signup") {
        const { data, error: err } = await createEmailLinkClient().auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: backHere(),
            data: { full_name: fullName.trim() || email.split("@")[0] },
          },
        });
        if (err) {
          setError(plain(err));
        } else if (data.session) {
          await supabase.auth.setSession(data.session);
          toast("Welcome to Cadence", "success", "Next, bring in your courses and timetable.");
          router.push("/connect");
        } else {
          toast("Account created", "info", "Open the link in your email. It signs you in.");
          setMode("signin");
        }
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (err) {
          setError(plain(err));
          setUnconfirmed(err.code === "email_not_confirmed");
        } else {
          toast("Signed in", "success");
          router.push("/today");
        }
      }
    } finally {
      setBusy(false);
    }
  }

  if (link)
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
        <Sun className="size-14" />
        <h1 className="mt-6 text-4xl">Is this <em>you?</em></h1>
        <p className="mt-4 leading-relaxed break-words text-muted-foreground">
          This link {link.reset ? "sets a new password for" : "signs you in as"} <strong className="text-foreground">{link.email}</strong>.
          {link.instead && ` You are signed in as ${link.instead} here, and that will end.`}
        </p>
        <Button size="lg" className="mt-8" disabled={busy} onClick={() => void useLink()}>{busy ? "One moment" : "Yes, continue"}</Button>
        <Button variant="ghost" className="mt-2" onClick={() => setLink(null)}>No, go back</Button>
      </main>
    );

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
          <h1 className="text-[clamp(2.5rem,min(13vw,10dvh),4.5rem)]">{mode === "signin" ? <>Welcome <em>back</em></> : mode === "signup" ? <>Join <em>Cadence</em></> : <>New <em>password</em></>}</h1>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            {mode === "signin"
              ? "Your day is the same on your phone, laptop and the web."
              : mode === "signup"
                ? "Make an account, then bring in your timetable from SRM."
                : mode === "forgot"
                  ? "We email you a link. It opens on any phone or computer."
                  : "Choose the password you want to use from now on."}
          </p>

          {(mode === "signin" || mode === "signup") && <ToggleGroup
            type="single"
            aria-label="Sign in or create an account"
            value={mode}
            onValueChange={(next) => {
              if (!next) return;
              setMode(next as Mode);
              setError(null);
            }}
            className="mt-8 rounded-full border border-foreground/30 p-1"
          >
            <ToggleGroupItem value="signin" className="flex-1 border-transparent bg-transparent">Sign in</ToggleGroupItem>
            <ToggleGroupItem value="signup" className="flex-1 border-transparent bg-transparent">Create account</ToggleGroupItem>
          </ToggleGroup>}

          <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-5">
            {mode === "signup" && (
              <div>
                <label htmlFor="full-name" className="mb-2 block text-sm text-muted-foreground">Full name</label>
                <Input id="full-name" required autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
            )}
            {mode !== "newpass" && <div>
              <label htmlFor="email" className="mb-2 block text-sm text-muted-foreground">Email</label>
              <Input id="email" type="email" required autoComplete="email" placeholder="you@srmist.edu.in" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>}
            {mode !== "forgot" && <div>
              <label htmlFor="password" className="mb-2 block text-sm text-muted-foreground">
                {mode === "signin" ? "Password" : "Password, 6 characters or more"}
              </label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPw ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-13"
                />
                <Button variant="ghost" size="icon" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? "Hide password" : "Show password"} className="absolute top-0.5 right-1">
                  {showPw ? <EyeOff /> : <Eye />}
                </Button>
              </div>
            </div>}

            {error && (
              <p role="alert" className="rounded-xl bg-destructive/12 px-4 py-3 text-sm leading-relaxed text-destructive">
                {error}
              </p>
            )}
            {unconfirmed && <Button variant="outline" disabled={busy} onClick={() => void sendAgain()}>Send the link again</Button>}

            <Button type="submit" size="lg" className="mt-1 w-full" disabled={busy}>
              {busy ? "One moment" : { signin: "Sign in", signup: "Create account", forgot: "Email me a link", newpass: "Save password" }[mode]}
            </Button>
            {(mode === "signin" || mode === "forgot") && (
              <Button
                variant="ghost"
                className="self-center"
                onClick={() => {
                  setMode(mode === "signin" ? "forgot" : "signin");
                  setError(null);
                }}
              >
                {mode === "signin" ? "Forgot password?" : "Back to sign in"}
              </Button>
            )}
          </form>
        </div>
      </div>
    </main>
  );
}
