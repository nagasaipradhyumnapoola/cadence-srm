import type { Metadata, Viewport } from "next";
import { Archivo, Onest } from "next/font/google";
import "./globals.css";
import { AppProviders } from "@/components/providers";

/** Headings and big numbers. The width axis is what makes them wide. */
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });

const onest = Onest({ subsets: ["latin"], variable: "--font-onest", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL("https://web-mrud.vercel.app"),
  title: "Cadence, the SRM student planner",
  description: "Classes, exam dates, notes, past papers, tasks and meetings for SRMIST Kattankulathur students.",
  applicationName: "Cadence",
  openGraph: { type: "website", siteName: "Cadence", title: "Cadence, the SRM student planner", description: "Classes, exam dates, notes and past papers for SRM KTR." },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: "Cadence", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#100f0e",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${archivo.variable} ${onest.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh antialiased selection:bg-primary selection:text-primary-foreground">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
