import type { Metadata, Viewport } from "next";
import { Red_Hat_Display, Red_Hat_Text } from "next/font/google";
import "./globals.css";
import { AppProviders } from "@/components/providers";

/** Titles and big numbers. The slanted cut is used for one word in a title and for small labels. */
const display = Red_Hat_Display({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-red-hat", display: "swap" });

const text = Red_Hat_Text({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-red-hat-text", display: "swap" });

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
  themeColor: "#000000",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${display.variable} ${text.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh antialiased selection:bg-primary selection:text-primary-foreground">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
