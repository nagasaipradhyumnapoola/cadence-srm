import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NEWEST, isNewer, newestReleases, outsideApp } from "@/lib/releases";

describe("releases", () => {
  it("gives the Android app an address its phone's browser opens", () => {
    expect(new URL(outsideApp(NEWEST[0].download_url)).hostname).toBe(`${new URL(NEWEST[0].download_url).hostname}.`);
  });

  it("compares versions by number", () => {
    expect(isNewer("1.10.0", "1.9.3")).toBe(true);
    expect(isNewer("1.2.0", "1.2.0")).toBe(false);
  });

  it("never offers an older app than the site knows about", () => {
    expect(newestReleases([{ platform: "android-apk", version: "1.0.0" }]).map((r) => r.version)).toEqual(NEWEST.map((r) => r.version));
  });

  it("offers a newer one from the database", () => {
    expect(newestReleases([{ platform: "windows-exe", version: "9.0.0" }]).map((r) => r.version)).toEqual([NEWEST[0].version, "9.0.0"]);
  });

  it("offers files that are really there, whole and unchanged", () => {
    for (const r of NEWEST) {
      const file = readFileSync(`public/files/${r.filename}`);
      expect(r.download_url.endsWith(`/files/${r.filename}`)).toBe(true);
      expect(file.length).toBe(r.size_bytes);
      expect(createHash("sha256").update(file).digest("hex")).toBe(r.sha256);
    }
  });
});
