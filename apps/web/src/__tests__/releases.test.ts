import { describe, expect, it } from "vitest";
import { NEWEST, isNewer, newestReleases } from "@/lib/releases";

describe("releases", () => {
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

  it("has a real size and checksum for every file", () => {
    for (const r of NEWEST) {
      expect(r.size_bytes).toBeGreaterThan(1_000_000);
      expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});
