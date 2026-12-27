export interface Release {
  platform: "android-apk" | "windows-exe";
  version: string;
  filename: string;
  download_url: string;
  size_bytes: number;
  sha256: string;
}

/** The files are in `public/files`. The whole address is needed for the code a phone scans. */
const FILES = "https://web-mrud.vercel.app/files";

/** The newest apps this version of the site knows about. The database can offer a newer one, never an older one. */
export const NEWEST: Release[] = [
  { platform: "android-apk", version: "1.4.2", filename: "Cadence-SRM-v1.4.2.apk", download_url: `${FILES}/Cadence-SRM-v1.4.2.apk`, size_bytes: 4924654, sha256: "d52dacf18d0b90f54fcfb5e0649ea2e2e18ca9f8da5c662e7e45a97147608a49" },
  { platform: "windows-exe", version: "1.4.2", filename: "Cadence-Desktop-v1.4.2.exe", download_url: `${FILES}/Cadence-Desktop-v1.4.2.exe`, size_bytes: 14228480, sha256: "cf26df6d9b361ab53dcb3999f7e61305e8c21ffb28c2ab8fda6efc077f3beb06" },
];

/**
 * The Android app cannot save files, and opens only other sites in the phone's browser. The dot at the end of
 * the name makes our own address look like another site to it, so every version of the app can fetch its update.
 */
export function outsideApp(url: string): string {
  return url.replace(/^(https:\/\/[^/:]+)(?=\/)/, "$1.");
}

export function isNewer(a: string, b: string): boolean {
  return a.localeCompare(b, "en", { numeric: true }) > 0;
}

export function newestReleases<T extends { platform: string; version: string }>(stored: T[]): Array<T | Release> {
  return NEWEST.map((known) => stored.filter((r) => r.platform === known.platform && isNewer(r.version, known.version)).sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1))[0] ?? known);
}
