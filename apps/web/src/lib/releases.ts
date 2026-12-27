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
  { platform: "android-apk", version: "1.4.0", filename: "Cadence-SRM-v1.4.0.apk", download_url: `${FILES}/Cadence-SRM-v1.4.0.apk`, size_bytes: 4923878, sha256: "0d332bd9096433f75863447c8bed63dd32ba164ecd8a9e43acbfe9bca6256159" },
  { platform: "windows-exe", version: "1.4.0", filename: "Cadence-Desktop-v1.4.0.exe", download_url: `${FILES}/Cadence-Desktop-v1.4.0.exe`, size_bytes: 14168064, sha256: "7ef5e559ec31e3677b38b57642e777641184bf9302621396a94fa917c6a4d668" },
];

export function isNewer(a: string, b: string): boolean {
  return a.localeCompare(b, "en", { numeric: true }) > 0;
}

export function newestReleases<T extends { platform: string; version: string }>(stored: T[]): Array<T | Release> {
  return NEWEST.map((known) => stored.filter((r) => r.platform === known.platform && isNewer(r.version, known.version)).sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1))[0] ?? known);
}
