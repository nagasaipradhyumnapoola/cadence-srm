export interface Release {
  platform: "android-apk" | "windows-exe";
  version: string;
  filename: string;
  download_url: string;
  size_bytes: number;
  sha256: string;
}

const FILES = "https://github.com/nagasaipradhyumnapoola/cadence-srm-releases/releases/download/v1.2.1";

/** The newest apps this version of the site knows about. The database can offer a newer one, never an older one. */
export const NEWEST: Release[] = [
  { platform: "android-apk", version: "1.2.1", filename: "Cadence-SRM-v1.2.1.apk", download_url: `${FILES}/Cadence-SRM-v1.2.1.apk`, size_bytes: 4564451, sha256: "94ac4a9f8d781e01455685f8c9e5208eed4d8cfb7ade53f3d6865759a2c657c4" },
  { platform: "windows-exe", version: "1.2.1", filename: "Cadence-Desktop-v1.2.1.exe", download_url: `${FILES}/Cadence-Desktop-v1.2.1.exe`, size_bytes: 8366592, sha256: "b273f2a02d5009834d79641e869603206d600a75afd763aa194f3c9c6d2c67d8" },
];

export function isNewer(a: string, b: string): boolean {
  return a.localeCompare(b, "en", { numeric: true }) > 0;
}

export function newestReleases<T extends { platform: string; version: string }>(stored: T[]): Array<T | Release> {
  return NEWEST.map((known) => stored.filter((r) => r.platform === known.platform && isNewer(r.version, known.version)).sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1))[0] ?? known);
}
