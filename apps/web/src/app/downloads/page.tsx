"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { Download } from "lucide-react";
import { Sun, Wordmark } from "@/components/brand";
import { Button, Card } from "@/components/ui";
import { formatBytes } from "@/lib/utils";

interface ReleaseItem {
  id: string;
  platform: "android-apk" | "windows-exe";
  version: string;
  filename: string;
  download_url: string;
  size_bytes: number;
}

const APPS = [
  { platform: "android-apk", name: "Android", button: "Download for Android", color: "#c3cfa3", steps: "Open the file on your phone. If Android asks, allow installs from your browser." },
  { platform: "windows-exe", name: "Windows", button: "Download for Windows", color: "#a6c0d6", steps: "Run the file. If Windows shows a warning, choose More info, then Run anyway." },
] as const;

export default function DownloadsPage() {
  const [releases, setReleases] = useState<ReleaseItem[] | null>(null);

  useEffect(() => {
    fetch("/api/v1/releases")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setReleases(d?.releases ?? []))
      .catch(() => setReleases([]));
  }, []);

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <Sun turning className="pointer-events-none absolute -top-44 -right-48 size-96 opacity-90 sm:size-160" />
      <div className="relative mx-auto max-w-5xl px-4 pb-16 sm:px-6">
        <header className="flex h-20 items-center justify-between">
          <Link href="/" aria-label="Cadence home" className="flex h-11 items-center gap-2">
            <Sun className="size-10" />
            <Wordmark className="h-[1.4rem]" />
          </Link>
          <Button variant="outline" className="bg-background/80 backdrop-blur-md hover:bg-background" asChild>
            <Link href="/today">Open in browser</Link>
          </Button>
        </header>
        <main id="main" className="pt-14 sm:pt-24">
          <h1 className="text-4xl sm:text-6xl">Get the app</h1>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-muted-foreground">The same Cadence, with its own icon. On an iPhone, open this site in Safari and choose Add to Home Screen.</p>
          <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2">
            {APPS.map((app) => {
              const release = releases?.find((r) => r.platform === app.platform);
              return (
                <Card key={app.platform} style={{ "--hue": app.color } as React.CSSProperties} className="tint flex flex-col justify-between gap-10 p-6 sm:p-8">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-3xl">{app.name}</h2>
                      <p className="mt-2 text-muted-foreground">{release ? `Version ${release.version}, ${formatBytes(release.size_bytes)}` : releases ? "Not out yet" : "Checking"}</p>
                    </div>
                    {release && app.platform === "android-apk" && (
                      <div className="hidden shrink-0 rounded-2xl bg-foreground p-2.5 md:block">
                        <QRCodeSVG value={release.download_url} size={92} bgColor="transparent" title="Scan with your phone to download the Android app" />
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-sm leading-relaxed text-muted-foreground">{app.steps}</p>
                    {release ? (
                      <Button size="lg" className="mt-5 w-full" asChild>
                        <a href={release.download_url} download>
                          <Download /> {app.button}
                        </a>
                      </Button>
                    ) : (
                      <Button size="lg" className="mt-5 w-full" disabled>
                        {app.button}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </main>
      </div>
    </div>
  );
}
