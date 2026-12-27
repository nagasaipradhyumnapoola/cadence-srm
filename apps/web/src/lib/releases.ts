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
  { platform: "android-apk", version: "1.4.1", filename: "Cadence-SRM-v1.4.1.apk", download_url: `${FILES}/Cadence-SRM-v1.4.1.apk`, size_bytes: 4924726, sha256: "5c741013861f3f20e0bb16ca00e9c199fd730baa1360e29bb46b9738afd51333" },
  { platform: "windows-exe", version: "1.4.1", filename: "Cadence-Desktop-v1.4.1.exe", download_url: `${FILES}/Cadence-Desktop-v1.4.1.exe`, size_bytes: 14227456, sha256: "84c5f5f14c0a690439ac6d3dc7d50cdb9170b0f49bf5da9d6eb7419be7de4a88" },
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
