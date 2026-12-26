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
  { platform: "android-apk", name: "Android", button: "Download for Android", color: "#47f55a", steps: "Open the file on your phone. If Android asks, allow installs from your browser." },
  { platform: "windows-exe", name: "Windows", button: "Download for Windows", color: "#8f8dff", steps: "Run the file. If Windows shows a warning, choose More info, then Run anyway." },
] as const;

export default function DownloadsPage() {
  const [releases, setReleases] = useState<ReleaseItem[] | null>(null);
  // The Android app cannot save files itself, so there the phone's browser has to.
  const [inAndroidApp, setInAndroidApp] = useState(false);
  useEffect(() => setInAndroidApp(navigator.userAgent.includes("CadenceAndroid")), []);

  useEffect(() => {
    fetch("/api/v1/releases")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setReleases(d?.releases ?? []))
      .catch(() => setReleases([]));
  }, []);

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <Sun turning clay className="pointer-events-none absolute -top-44 -right-48 size-96 opacity-90 sm:size-160" />
      <div className="relative mx-auto max-w-6xl px-5 pb-24 sm:px-8">
        <header className="flex h-16 items-center justify-between">
          <Link href="/" aria-label="Cadence home" className="flex h-11 items-center gap-2">
            <Sun className="size-10" />
            <Wordmark className="h-[1.4rem]" />
          </Link>
          <Button variant="outline" className="bg-background hover:bg-muted" asChild>
            <Link href="/today">Open in browser</Link>
          </Button>
        </header>
        <main id="main" className="pt-8 sm:pt-12">
          <h1 className="text-5xl sm:text-7xl">Get the <em>app</em></h1>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-muted-foreground">The same Cadence, with its own icon. On an iPhone, open this site in Safari and choose Add to Home Screen.</p>
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
            {APPS.map((app) => {
              const release = releases?.find((r) => r.platform === app.platform);
              return (
                <Card key={app.platform} style={{ "--hue": app.color } as React.CSSProperties} className="lit flex flex-col justify-between gap-6 p-6 sm:p-7">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-4xl">{app.name}</h2>
                      <p className="mt-2 text-muted-foreground">{release ? `Version ${release.version}, ${formatBytes(release.size_bytes)}` : releases ? "Not out yet" : "Checking"}</p>
                    </div>
                    {release && app.platform === "android-apk" && (
                      <div className="hidden shrink-0 rounded-2xl bg-white p-2.5 text-black md:block">
                        <QRCodeSVG value={release.download_url} size={92} bgColor="transparent" title="Scan with your phone to download the Android app" />
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-sm leading-relaxed text-muted-foreground">{app.steps}</p>
                    {inAndroidApp ? (
                      <p className="mt-5 rounded-2xl bg-black px-5 py-4 text-white">Open web-mrud.vercel.app/downloads in your browser to download this file.</p>
                    ) : release ? (
                      <Button size="lg" variant="outline" className="mt-5 w-full border-black bg-black text-white hover:bg-black/80" asChild>
                        <a href={release.download_url} download>
                          <Download /> {app.button}
                        </a>
                      </Button>
                    ) : (
                      <Button size="lg" variant="outline" className="mt-5 w-full border-black bg-black text-white hover:bg-black/80" disabled>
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
