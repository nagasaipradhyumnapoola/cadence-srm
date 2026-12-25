/** Server only: the index is about 1 MB, so pages ask /api/v1/library for the part they need. */
import raw from "@/data/srm_study_library.json";
import type { LibraryHit, LibraryItem, LibraryKind, LibraryShelf, LibraryStrategy, LibrarySubjectDetail, LibrarySubjectSummary } from "./study-library-types";

type Row = [
  name: string,
  shelf: LibraryShelf,
  unit: number,
  test: number,
  /** Year and month as 202505. */
  when: number,
  kind: LibraryKind,
  source: string,
  /** A link, a path in the source's repository, or the paths of an album's pictures. */
  ref: string | string[],
  big: 0 | 1,
  note: string | null,
];

interface RawSubject {
  slug: string;
  name: string;
  short: string | null;
  semesters: number[];
  aliases: string;
  codes: string[];
  tip: string | null;
  strategies: LibraryStrategy[];
  items: Row[];
}

interface RawLibrary {
  updated: string;
  index: string;
  sources: Record<string, { label: string; home?: string; cdn?: string; raw?: string }>;
  subjects: RawSubject[];
}

const library = raw as unknown as RawLibrary;
const OFFICIAL_ID = /\/pyqs\/v1\//;

const PAPERS: LibraryShelf[] = ["endsem", "ct", "papers"];
/** What people type for each shelf. */
const SHELF_WORDS: Record<LibraryShelf, string> = {
  endsem: "end sem semester pyq pyqs past paper question previous year",
  ct: "cycle test pyq pyqs past paper question previous year",
  papers: "pyq pyqs past paper question previous year",
  questions: "question bank qb mcq important practice tutorial",
  notes: "notes",
  lab: "lab manual record experiment",
  assignments: "assignment",
  syllabus: "syllabus lesson plan",
  books: "book textbook",
  projects: "project",
  videos: "video",
};
const norm = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9+]+/g, " ").trim();
/** 21CSC201J and 18CSC201J are the same course under different regulations. */
const codeBody = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^\d{2}(?=[A-Z])/, "");

const INDEX = library.subjects.map((s) => ({
  raw: s,
  name: norm(s.name),
  text: `${norm(s.name)} ${s.aliases} ${s.codes.join(" ").toLowerCase()} ${s.codes.map(codeBody).join(" ").toLowerCase()}`,
  aliases: s.aliases.split(" ").filter(Boolean),
}));
type Indexed = (typeof INDEX)[number];

export const LIBRARY_INFO = {
  updated: library.updated,
  files: library.subjects.reduce((n, s) => n + s.items.length, 0),
  subjects: library.subjects.length,
  sources: [...new Map(Object.values(library.sources).map((s) => [s.label, { label: s.label, url: s.home ?? null }])).values()],
};

function shortHash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function driveEmbed(url: string): string | null {
  const folder = /\/folders\/([-\w]+)/.exec(url)?.[1];
  if (folder) return `https://drive.google.com/embeddedfolderview?id=${folder}#list`;
  const doc = /docs\.google\.com\/(document|presentation|spreadsheets)\/d\/([-\w]+)/.exec(url);
  if (doc) return `https://docs.google.com/${doc[1]}/d/${doc[2]}/preview`;
  const file = /(?:\/d\/|[?&]id=)([-\w]{20,})/.exec(url)?.[1];
  return file ? `https://drive.google.com/file/d/${file}/preview` : null;
}

const TYPES: Record<string, string> = { pdf: "PDF", ppt: "Slides", pptx: "Slides", doc: "Word", docx: "Word", xls: "Sheet", xlsx: "Sheet" };

function toItem(row: Row): LibraryItem {
  const [name, shelf, unit, test, when, kind, sourceKey, ref, big, note] = row;
  const source = library.sources[sourceKey];
  const first = Array.isArray(ref) ? ref[0] : ref;
  const encode = (path: string) => path.split("/").map(encodeURIComponent).join("/");
  let url = first;
  let embed: string | null = null;
  let pages: string[] | undefined;
  if (sourceKey.startsWith("gh:")) {
    // jsDelivr does not serve Office files or anything over 20 MB, so GitHub itself opens those.
    const base = kind === "office" || big ? source.raw : source.cdn;
    const commit = /@([0-9a-f]{40})\//.exec(source.cdn ?? "")?.[1];
    if (Array.isArray(ref)) {
      pages = ref.map((path) => `${base}${encode(path)}`);
      embed = pages[0];
      url = `${source.home}/tree/${commit}/${encode(first.slice(0, first.lastIndexOf("/")))}`;
    } else {
      const file = `${base}${encode(first)}`;
      url = `${source.home}/blob/${commit}/${encode(first)}`;
      if (!big) embed = kind === "office" ? `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(file)}` : file;
    }
  } else if (kind === "drive" || kind === "folder") {
    embed = driveEmbed(first);
  } else if (kind === "pdf" && OFFICIAL_ID.test(first)) {
    // That storage does not allow cross-site reads, so our own server passes the file through.
    embed = `/api/v1/library/file?path=${encodeURIComponent(new URL(first).pathname)}`;
  }
  const extension = /\.([a-z]+)$/i.exec(first)?.[1]?.toLowerCase() ?? "";
  const type = pages ? `${pages.length} pictures` : kind === "image" ? "Picture" : kind === "folder" ? "Folder" : kind === "link" ? "Link" : kind === "drive" ? "Drive" : (TYPES[extension] ?? "File");
  return {
    key: shortHash(`${sourceKey}|${Array.isArray(ref) ? ref.join("|") : ref}`),
    name,
    shelf,
    unit: unit || null,
    test: test || null,
    year: when ? Math.floor(when / 100) || null : null,
    kind,
    type,
    url,
    embed,
    pages,
    note,
    source: source?.label ?? "Shared link",
    sourceUrl: source?.home ?? null,
  };
}

function summary({ raw: s }: Indexed): LibrarySubjectSummary {
  const count = (test: (shelf: LibraryShelf) => boolean) => s.items.filter((i) => test(i[1])).length;
  return {
    slug: s.slug,
    name: s.name,
    short: s.short,
    semesters: s.semesters,
    codes: s.codes,
    papers: count((k) => PAPERS.includes(k)),
    questions: count((k) => k === "questions"),
    notes: count((k) => k === "notes"),
    total: s.items.length,
  };
}

export function getSubject(slug: string): LibrarySubjectDetail | null {
  const found = INDEX.find((s) => s.raw.slug === slug);
  if (!found) return null;
  return { ...summary(found), tip: found.raw.tip, strategies: found.raw.strategies, items: found.raw.items.map(toItem) };
}

/** Finds the library subject for one of a student's courses, by code first and then by name. */
export function matchCourse(code: string, title: string): LibrarySubjectSummary | null {
  const body = codeBody(code);
  const byCode = body.length >= 5 ? INDEX.find((s) => s.raw.codes.some((c) => codeBody(c) === body)) : undefined;
  if (byCode) return summary(byCode);
  const STOP = new Set(["and", "the", "of", "for", "to", "in", "with", "a"]);
  const words = (s: string) => new Set(norm(s).split(" ").filter((w) => w && !STOP.has(w)).map((w) => w.replace(/s$/, "")));
  const want = words(title);
  if (!want.size) return null;
  let best: { s: Indexed; score: number } | null = null;
  for (const s of INDEX) {
    const have = words(s.raw.name);
    const shared = [...want].filter((w) => have.has(w)).length;
    const score = shared / new Set([...want, ...have]).size;
    if (score > (best?.score ?? 0)) best = { s, score };
  }
  return best && best.score >= 0.6 ? summary(best.s) : null;
}

export function searchLibrary(options: { q?: string; semester?: number; limit?: number }): {
  subjects: LibrarySubjectSummary[];
  items: LibraryHit[];
} {
  const { semester, limit = 30 } = options;
  const words = norm(options.q ?? "").split(" ").filter(Boolean);
  const pool = semester ? INDEX.filter((s) => s.raw.semesters.includes(semester)) : INDEX;
  if (!words.length) {
    return { subjects: pool.map(summary), items: [] };
  }

  const phrase = words.join(" ");
  const rank = (s: Indexed) =>
    s.aliases.includes(phrase) || s.name === phrase ? 0 : s.name.startsWith(phrase) ? 1 : s.name.includes(phrase) ? 2 : 3;
  const subjects = pool
    .filter((s) => words.every((w) => (w.length < 3 ? s.text.split(" ").some((t) => t === w) : s.text.includes(w))))
    .sort((a, b) => rank(a) - rank(b) || b.raw.items.length - a.raw.items.length);

  // A file matches when each word is in its name or its subject, and its own name adds at least one.
  const hits: Array<{ s: Indexed; row: Row; score: number }> = [];
  for (const s of pool) {
    for (const row of s.raw.items) {
      const [name, shelf, unit, test, when, , , , , note] = row;
      const own = `${norm(name.replace(/ \(\d+\)$/, ""))} ${norm(note ?? "")} ${unit ? `unit ${unit} unit${unit}` : ""} ${test ? `ct ${test} ct${test}` : ""} ${when ? Math.floor(when / 100) : ""}`;
      const ownWords = own.split(" ");
      let score = 0;
      const all = words.every((w) => {
        // Short words must match whole, or "2" would match every year.
        if (w.length < 3 ? ownWords.includes(w) : own.includes(w)) score += 10;
        else if (w.length > 1 && SHELF_WORDS[shelf].split(" ").includes(w)) score += 6;
        else return w.length < 3 ? s.text.split(" ").includes(w) : s.text.includes(w);
        return true;
      });
      if (all && score) hits.push({ s, row, score: score - rank(s) + (shelf === "endsem" && row[6] === "srm-official" ? 0.5 : 0) });
    }
  }
  hits.sort((a, b) => b.score - a.score);
  return {
    subjects: subjects.map(summary),
    items: hits.slice(0, limit).map(({ s, row }) => ({ ...toItem(row), slug: s.raw.slug, subject: s.raw.name })),
  };
}
