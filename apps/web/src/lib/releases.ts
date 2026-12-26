export interface Release {
  platform: "android-apk" | "windows-exe";
  version: string;
  filename: string;
  download_url: string;
  size_bytes: number;
  sha256: string;
}

const FILES = "https://github.com/nagasaipradhyumnapoola/cadence-srm-releases/releases/download/v1.2.0";

/** The newest apps this version of the site knows about. The database can offer a newer one, never an older one. */
export const NEWEST: Release[] = [
  { platform: "android-apk", version: "1.2.0", filename: "Cadence-SRM-v1.2.0.apk", download_url: `${FILES}/Cadence-SRM-v1.2.0.apk`, size_bytes: 4564451, sha256: "edc36707948105d4b89960dd8ace81ed12de11580a22dee3188b5f08bb9b9e67" },
  { platform: "windows-exe", version: "1.2.0", filename: "Cadence-Desktop-v1.2.0.exe", download_url: `${FILES}/Cadence-Desktop-v1.2.0.exe`, size_bytes: 8366592, sha256: "84914757807ffb295d5bb81e5b38abad4156df4ac9b11a53c74c6d47ea73b66c" },
];

export function isNewer(a: string, b: string): boolean {
  return a.localeCompare(b, "en", { numeric: true }) > 0;
}

export function newestReleases<T extends { platform: string; version: string }>(stored: T[]): Array<T | Release> {
  return NEWEST.map((known) => stored.filter((r) => r.platform === known.platform && isNewer(r.version, known.version)).sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1))[0] ?? known);
}
