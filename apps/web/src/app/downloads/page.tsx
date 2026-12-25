"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { Download, Smartphone, Monitor, ShieldCheck, ArrowLeft, CheckCircle2, ExternalLink } from "lucide-react";
import { Button, Card, Badge } from "@/components/ui";
import { PipAvatar } from "@/components/pip-pet";
import { formatBytes } from "@/lib/utils";

interface ReleaseItem {
  id: string;
  platform: "android-apk" | "windows-exe";
  version: string;
  filename: string;
  download_url: string;
  size_bytes: number;
  sha256: string | null;
  release_notes: string;
  published_at: string;
}

export default function DownloadsPage() {
  const [releases, setReleases] = useState<ReleaseItem[]>([]);
  const [repoUrl, setRepoUrl] = useState<string>("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/v1/releases")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setReleases(d.releases ?? []);
          setRepoUrl(d.releases_repo_url ?? "");
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const apk = releases.find((r) => r.platform === "android-apk");
  const exe = releases.find((r) => r.platform === "windows-exe");

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--text)]">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="mb-8 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)]">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Cadence
          </Link>
          <Link href="/scheduling">
            <Button variant="outline" size="sm">Open Web App</Button>
          </Link>
        </div>

        <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Badge tone="teal">Cross-Platform Suite</Badge>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
              Download Cadence & Pip Pet
            </h1>
            <p className="mt-2 max-w-xl text-sm text-[var(--text-muted)]">
              Same live Supabase backend, same booking links, same verified SRM day orders — built natively for Android and Windows desktop with your animated companion pet <strong>Pip</strong>.
            </p>
          </div>
          <PipAvatar mood="happy" size={86} />
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {/* Android APK Card */}
          <Card className="flex flex-col justify-between p-6">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]">
                  <Smartphone className="h-6 w-6" />
                </div>
                <Badge tone={apk ? "green" : "amber"}>
                  {apk ? `v${apk.version} Ready` : loading ? "Checking..." : "Pending Upload"}
                </Badge>
              </div>
              <h2 className="mt-5 text-xl font-extrabold">Cadence for Android (.apk)</h2>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                Native Expo/React Native app with Scheduling, Meetings, Contacts, Discover, RAG Assistant, floating Pip bubble, and local class notifications.
              </p>

              <ul className="mt-4 space-y-2 text-xs text-[var(--text-muted)]">
                <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[var(--success)]" /> Direct sideload APK · Android 8.0+</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[var(--success)]" /> Connected to live Vercel production API</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[var(--success)]" /> Local offline class reminders</li>
              </ul>

              {apk && (
                <div className="mt-5 flex items-center gap-4 rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                  <div className="shrink-0 rounded-xl bg-white p-2">
                    <QRCodeSVG value={apk.download_url} size={78} />
                  </div>
                  <div className="min-w-0 text-xs">
                    <p className="font-bold text-[var(--text)]">Scan to install on phone</p>
                    <p className="mt-0.5 text-[var(--text-muted)]">Size: {formatBytes(apk.size_bytes)}</p>
                    {apk.sha256 && (
                      <p className="mt-1 truncate font-mono-tabular text-[10px] text-[var(--text-muted)]" title={apk.sha256}>
                        SHA256: {apk.sha256.slice(0, 18)}…
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6">
              {apk ? (
                <a href={apk.download_url} download className="block">
                  <Button size="lg" className="w-full">
                    <Download className="h-4 w-4" />
                    Download Android APK ({formatBytes(apk.size_bytes)})
                  </Button>
                </a>
              ) : (
                <Button size="lg" className="w-full" disabled>
                  APK build publishing shortly
                </Button>
              )}
            </div>
          </Card>

          {/* Windows Desktop Pet EXE Card */}
          <Card className="flex flex-col justify-between p-6">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Monitor className="h-6 w-6" />
                </div>
                <Badge tone={exe ? "green" : "amber"}>
                  {exe ? `v${exe.version} Ready` : loading ? "Checking..." : "Pending Upload"}
                </Badge>
              </div>
              <h2 className="mt-5 text-xl font-extrabold">Pip Desktop Pet + App (.exe)</h2>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                Ultra-lightweight native Tauri v2 Windows app featuring a transparent, always-on-top, draggable <strong>Pip</strong> screen pet synced to your live day order, classes & pending invites.
              </p>

              <ul className="mt-4 space-y-2 text-xs text-[var(--text-muted)]">
                <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[var(--success)]" /> Frameless transparent always-on-top Pet window</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[var(--success)]" /> Click Pip for quick actions & full Cadence workspace</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[var(--success)]" /> Global hotkey + System Tray + tiny native footprint</li>
              </ul>

              {exe && (
                <div className="mt-5 rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
                  <p className="font-bold text-[var(--text)]">Release metadata</p>
                  <p className="mt-1 text-[var(--text-muted)]">File: {exe.filename} · Size: {formatBytes(exe.size_bytes)}</p>
                  {exe.sha256 && (
                    <p className="mt-1 truncate font-mono-tabular text-[10px] text-[var(--text-muted)]" title={exe.sha256}>
                      SHA256: {exe.sha256}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="mt-6">
              {exe ? (
                <a href={exe.download_url} download className="block">
                  <Button size="lg" variant="accent" className="w-full">
                    <Download className="h-4 w-4" />
                    Download Windows .exe ({formatBytes(exe.size_bytes)})
                  </Button>
                </a>
              ) : (
                <Button size="lg" variant="accent" className="w-full" disabled>
                  Windows .exe publishing shortly
                </Button>
              )}
            </div>
          </Card>
        </div>

        <Card className="mt-6 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[var(--success)]" />
            <span>
              All release binaries are SHA-256 verified and distributed cleanly without source code or server API keys embedded inside client installers.
            </span>
          </div>
          {repoUrl && (
            <a
              href={repoUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              View All Releases <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </Card>
      </div>
    </div>
  );
}
