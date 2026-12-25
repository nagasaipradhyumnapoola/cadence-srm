import { describe, expect, it } from "vitest";
import library from "@/data/srm_study_library.json";
import { getSubject, matchCourse, searchLibrary } from "@/lib/study-library";

const { subjects } = searchLibrary({});

describe("study library", () => {
  it("has no repeated subject, file or name", () => {
    expect(new Set(subjects.map((s) => s.name)).size).toBe(subjects.length);
    for (const { slug } of subjects) {
      const items = getSubject(slug)!.items;
      expect(new Set(items.map((i) => i.key)).size, slug).toBe(items.length);
      expect(new Set(items.map((i) => `${i.shelf}|${i.unit}|${i.test}|${i.name.toLowerCase()}`)).size, slug).toBe(items.length);
    }
  });

  it("shows clean names and safe links only", () => {
    for (const { slug } of subjects) {
      const s = getSubject(slug)!;
      for (const i of s.items) {
        expect(i.name.trim().length, slug).toBeGreaterThan(1);
        expect(i.name, slug).not.toMatch(/\.(pdf|docx?|pptx?)$|[0-9a-f]{20,}|^[\s\-:.]|\(\s*\)/i);
        expect(i.url, i.name).toMatch(/^https?:\/\//);
        if (i.embed) expect(i.embed).toMatch(/^(https:\/\/|\/api\/v1\/library\/file\?)/);
      }
      for (const t of s.strategies) expect(t.name).not.toMatch(/^\{/);
    }
  });

  it("lists end semester papers newest first and notes by unit", () => {
    for (const { slug } of subjects) {
      const items = getSubject(slug)!.items;
      const years = items.filter((i) => i.shelf === "endsem").map((i) => i.year ?? 0);
      expect(years, slug).toEqual([...years].sort((a, b) => b - a));
      const units = items.filter((i) => i.shelf === "notes").map((i) => i.unit ?? 9);
      expect(units, slug).toEqual([...units].sort((a, b) => a - b));
    }
  });

  it("finds files the way students ask for them", () => {
    const dbms = searchLibrary({ q: "dbms unit 3" });
    expect(dbms.items.length).toBeGreaterThan(3);
    expect(dbms.items.slice(0, 5).every((i) => i.slug === "database-management-systems" && i.unit === 3)).toBe(true);
    const os = searchLibrary({ q: "os ct1 answer key" });
    expect(os.items[0]).toMatchObject({ slug: "operating-systems", shelf: "ct", test: 1 });
    expect(searchLibrary({ q: "zzzz qqqq" }).items).toEqual([]);
  });

  it("matches a student's course by code, then by name", () => {
    expect(matchCourse("21CSC205P", "Database Management Systems")?.slug).toBe("database-management-systems");
    expect(matchCourse("99XYZ999T", "Operating Systems")?.slug).toBe("operating-systems");
    expect(matchCourse("99XYZ999T", "Underwater Basket Weaving")).toBeNull();
  });

  it("credits every source", () => {
    const sources = library.sources as Record<string, { label: string }>;
    for (const s of library.subjects) for (const row of s.items) expect(sources[row[6] as string]?.label).toBeTruthy();
  });
});
