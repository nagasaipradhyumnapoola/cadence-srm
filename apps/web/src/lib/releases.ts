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
  { platform: "android-apk", version: "1.3.0", filename: "Cadence-SRM-v1.3.0.apk", download_url: `${FILES}/Cadence-SRM-v1.3.0.apk`, size_bytes: 4914730, sha256: "641fe4788226615959aebcbfd13985a71f9a64b4379c4f90be53914072f2ed6a" },
  { platform: "windows-exe", version: "1.3.0", filename: "Cadence-Desktop-v1.3.0.exe", download_url: `${FILES}/Cadence-Desktop-v1.3.0.exe`, size_bytes: 13808640, sha256: "33c2bca840f535e520c6bb574d18df35405aedf2a9182f4eea2c39947db39da0" },
];

export function isNewer(a: string, b: string): boolean {
  return a.localeCompare(b, "en", { numeric: true }) > 0;
}

export function newestReleases<T extends { platform: string; version: string }>(stored: T[]): Array<T | Release> {
  return NEWEST.map((known) => stored.filter((r) => r.platform === known.platform && isNewer(r.version, known.version)).sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1))[0] ?? known);
}
