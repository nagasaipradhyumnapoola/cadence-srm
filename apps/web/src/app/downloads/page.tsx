"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { Download, Smartphone, Monitor, ArrowLeft } from "lucide-react";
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
}

export default function DownloadsPage() {
  const [releases, setReleases] = useState<ReleaseItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/v1/releases")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setReleases(d.releases ?? []);
      })
      .finally(() => setLoading(false));
  }, []);

  const apk = releases.find((r) => r.platform === "android-apk");
  const exe = releases.find((r) => r.platform === "windows-exe");

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg)] text-[var(--text)]">
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-10 sm:px-6">
        <div className="mb-10 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)]">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Link>
          <Link href="/scheduling">
            <Button variant="outline" size="sm">Open Web App</Button>
          </Link>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
              Download Cadence
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-muted)]">
              Android & Windows — with Pip built in.
            </p>
          </div>
          <PipAvatar mood="happy" size={72} />
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          {/* Android */}
          <Card className="flex flex-col justify-between p-6">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]">
                  <Smartphone className="h-5 w-5" />
                </div>
                <Badge tone={apk ? "green" : "neutral"}>
                  {apk ? `v${apk.version}` : loading ? "..." : "Soon"}
                </Badge>
              </div>
              <h2 className="mt-5 text-xl font-extrabold">Android</h2>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                {apk ? `APK · ${formatBytes(apk.size_bytes)}` : "Mobile app"}
              </p>

              {apk && (
                <div className="mt-5 flex items-center gap-3.5">
                  <div className="shrink-0 rounded-xl border border-[var(--border)] bg-white p-2">
                    <QRCodeSVG value={apk.download_url} size={68} />
                  </div>
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    Scan to install
                  </p>
                </div>
              )}
            </div>

            <div className="mt-6">
              {apk ? (
                <a href={apk.download_url} download className="block">
                  <Button size="lg" className="w-full whitespace-nowrap">
                    <Download className="h-4 w-4 shrink-0" />
                    Download APK
                  </Button>
                </a>
              ) : (
                <Button size="lg" className="w-full" disabled>
                  Coming soon
                </Button>
              )}
            </div>
          </Card>

          {/* Windows */}
          <Card className="flex flex-col justify-between p-6">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Monitor className="h-5 w-5" />
                </div>
                <Badge tone={exe ? "green" : "neutral"}>
                  {exe ? `v${exe.version}` : loading ? "..." : "Soon"}
                </Badge>
              </div>
              <h2 className="mt-5 text-xl font-extrabold">Windows</h2>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                {exe ? `EXE · ${formatBytes(exe.size_bytes)}` : "Desktop app"}
              </p>
              <p className="mt-5 text-xs text-[var(--text-muted)]">
                Includes floating Pip desktop pet.
              </p>
            </div>

            <div className="mt-6">
              {exe ? (
                <a href={exe.download_url} download className="block">
                  <Button size="lg" variant="accent" className="w-full whitespace-nowrap">
                    <Download className="h-4 w-4 shrink-0" />
                    Download .exe
                  </Button>
                </a>
              ) : (
                <Button size="lg" variant="accent" className="w-full" disabled>
                  Coming soon
                </Button>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
