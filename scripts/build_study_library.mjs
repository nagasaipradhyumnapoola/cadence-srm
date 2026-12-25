/**
 * Builds apps/web/src/data/srm_study_library.json: one index of links to notes and past papers.
 * It stores links only. Every file stays with its owner, and each entry keeps its source's name.
 *
 * Get the catalogue first, then run this:
 *   gh repo clone Marzykun/srm-notes <folder> -- --depth 1
 *   node scripts/build_study_library.mjs <folder>/data/notes.json [<file lists>]
 *
 * The optional file lists remove exact copies. Make one for each GitHub source, named owner__repo.json:
 *   gh api "repos/<owner>/<repo>/git/trees/HEAD?recursive=1" > <file lists>/<owner>__<repo>.json
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SAME_SUBJECT, naturally, readableName, shortName, sortFile, subjectName, topicFolder, wordsOf } from "./library_sort.mjs";

const [input, lists] = process.argv.slice(2);
if (!input) {
  console.error("Usage: node scripts/build_study_library.mjs <path to notes.json>");
  process.exit(1);
}
const here = (p) => new URL(p, import.meta.url);
const hub = JSON.parse(readFileSync(input, "utf8"));
const helper = JSON.parse(readFileSync(here("../apps/web/src/data/srm_helper_catalog.json"), "utf8"));

/** Short names students type. */
const ALIASES = {
  "calculus-and-linear-algebra": "cla",
  "programming-for-problem-solving": "pps",
  "advanced-calculus-and-complex-analysis": "acca",
  "electrical-and-electronics-engineering": "eee beee",
  "semiconductor-physics-and-computational-methods": "spcm",
  "object-oriented-design-and-programming": "oodp oops cpp",
  "data-structures-and-algorithm": "dsa",
  "computer-organization-and-architecture": "coa",
  "operating-systems": "os",
  "transforms-and-boundary-value-problems": "tbvp",
  "advanced-programming-practice": "app",
  "design-thinking-and-methodology": "dtm",
  "design-and-analysis-of-algorithms": "daa",
  "database-management-systems": "dbms sql",
  "artificial-intelligence": "ai",
  "probability-and-queueing-theory": "pqt",
  "discrete-mathematics": "dm",
  "formal-language-and-automata": "fla flat toc",
  "computer-networks": "cn",
  "machine-learning": "ml",
  "compiler-design": "cd",
  "foundation-of-data-science-fds": "fds",
  "internet-of-things-iot": "iot",
  "numerical-methods-and-analysis": "nma",
  "analog-and-digital-electronics": "ade",
  "digital-signal-processing": "dsp",
  "software-engineering-and-project-management-sepm": "sepm se",
  "digital-logic-design": "dld",
  "management-principles-for-engineers": "mpe",
  "full-stack-web-development": "fswd",
};

const DRIVE = { file: "drive", doc: "drive", slides: "drive", sheet: "drive", folder: "folder" };
const slugify = (name) => name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const driveId = (url) => /(?:\/d\/|\/folders\/|[?&]id=)([-\w]{20,})/.exec(url)?.[1];
const isWeb = (url) => /^https:\/\//.test(url ?? "");
const helperKind = (kind) => (kind === "gdrive_folder" ? "folder" : kind.startsWith("g") ? "drive" : "link");
const helperRows = (s) =>
  [
    ["pyqs", s.pyqs],
    ["notes", s.notes],
  ].flatMap(([section, list]) =>
    list.filter((i) => isWeb(i.url)).map((i) => [i.label, section, helperKind(i.kind), "drive", i.url, 0])
  );

const helperSubjects = new Map();
for (const { subjects } of helper.semesters) for (const s of subjects) helperSubjects.set(slugify(s.name), s);

const subjects = [];
for (const [slug, s] of Object.entries(hub.subjects)) {
  const items = [];
  const seen = new Set();
  // Row: [name, section, kind, source key, path or link, 1 when too large to preview]
  const add = (row) => {
    if (!row[4] || seen.has(row[4])) return;
    seen.add(row[4]);
    items.push(row);
  };
  for (const section of s.sections) {
    const key = section.key === "strategies" ? "notes" : section.key;
    for (const i of section.items) {
      const source = i.source ?? "drive";
      const github = source.startsWith("gh:");
      if (!github && !isWeb(i.url)) continue;
      const kind = DRIVE[i.kind] ?? (["pdf", "office", "image"].includes(i.kind) ? i.kind : "link");
      add([i.name.trim(), key, kind, source, github ? i.id : i.url, i.big ? 1 : 0]);
    }
  }
  if (s.syllabus && isWeb(s.syllabus.url)) add(["Syllabus", "notes", "drive", s.source ?? "drive", s.syllabus.url, 0]);

  // Anything THE HELPER has that the hub does not.
  const extra = helperSubjects.get(slug);
  const known = new Set(items.map((r) => driveId(r[4])).filter(Boolean));
  if (extra) for (const row of helperRows(extra)) if (!known.has(driveId(row[4]))) add(row);
  if (!items.length) continue;

  // Course codes come from file paths. A code must be common in the subject to count as its code.
  const codes = new Map();
  for (const row of items)
    for (const code of new Set(row[4].toUpperCase().match(/\b(?:1[58]|2[0-9])[A-Z]{2,4}\d{3}[A-Z]?\b/g) ?? []))
      codes.set(code, (codes.get(code) ?? 0) + 1);
  const most = Math.max(0, ...codes.values());

  subjects.push({
    slug,
    name: s.name,
    semesters: s.semesters.filter((n) => Number.isInteger(n)),
    aliases: ALIASES[slug] ?? "",
    codes: [...codes]
      .filter(([, n]) => n >= Math.max(2, most * 0.25))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([c]) => c),
    tip: extra?.tip ?? null,
    strategies: extra?.strategies ?? [],
    items,
  });
}

// Subjects only THE HELPER lists, unless the hub files the same links under another name.
const have = new Set(subjects.map((s) => s.slug));
const allIds = new Set(subjects.flatMap((s) => s.items.map((r) => driveId(r[4]))).filter(Boolean));
for (const [slug, s] of helperSubjects) {
  if (have.has(slug)) continue;
  const items = helperRows(s).filter((r) => !allIds.has(driveId(r[4])));
  if (items.length)
    subjects.push({ slug, name: s.name, semesters: [s.semester], aliases: "", codes: [], tip: s.tip, strategies: s.strategies, items });
}

// A file whose own course code belongs to another subject was filed in the wrong folder.
const ownerOf = new Map();
for (const s of subjects) for (const c of s.codes) ownerOf.set(c, ownerOf.has(c) ? null : s);
let moved = 0;
for (const s of subjects) {
  if (!s.codes.length) continue;
  s.items = s.items.filter((row) => {
    const code = /\b(?:18|21)[A-Z]{3}\d{3}[A-Z]\b/.exec(row[0].split(" / ").at(-1).toUpperCase())?.[0];
    const owner = code && !s.codes.includes(code) ? ownerOf.get(code) : null;
    if (!owner || owner === s || row[1] === "official") return true;
    if (process.env.SHOW_MOVES) console.log(`${s.slug} to ${owner.slug}: ${row[0]}`);
    if (!owner.items.some((r) => r[4] === row[4])) owner.items.push(row);
    moved++;
    return false;
  });
}

for (const [from, to] of Object.entries(SAME_SUBJECT)) {
  const extra = subjects.find((s) => s.slug === from);
  const main = subjects.find((s) => s.slug === to);
  if (!extra || !main) continue;
  main.items.push(...extra.items.filter((r) => !main.items.some((m) => m[4] === r[4])));
  subjects.splice(subjects.indexOf(extra), 1);
}

// Exact copies share a Git hash, whichever repository they sit in.
const hashes = new Map();
if (lists)
  for (const key of Object.keys(hub.sources).filter((k) => k.startsWith("gh:"))) {
    const file = join(lists, `${key.slice(3).replace("/", "__")}.json`);
    if (existsSync(file)) for (const t of JSON.parse(readFileSync(file, "utf8")).tree) hashes.set(`${key}|${t.path}`, t.sha);
  }

const SHELVES = ["endsem", "ct", "papers", "questions", "notes", "lab", "assignments", "syllabus", "books", "projects", "videos"];
const ALBUM_MIN = 3;
let copies = 0;

/** Row: [name, shelf, unit, test, yyyymm, kind, source key, link or path or list of paths, too large to preview, folder] */
function shelve(items, words) {
  const sorted = items.map((row) => {
    const place = sortFile({ path: row[0], section: row[1] });
    return { row, place, name: shortName(readableName(row[0], place), place, words), hash: hashes.get(`${row[3]}|${row[4]}`) };
  });

  // Keep the copy with the most useful name.
  const best = new Map();
  for (const f of sorted) {
    const id = f.hash ?? `${f.row[3]}|${f.row[4]}`;
    const score = (f.place.unit || f.place.test ? 100 : 0) + (f.place.shelf === "notes" ? 0 : 50) + Math.min(f.name.length, 40);
    const old = best.get(id);
    if (old) copies++;
    if (!old || score > old.score) best.set(id, { ...f, score });
  }

  // Photos of one set of pages become one entry.
  const albums = new Map();
  const files = [];
  for (const f of best.values()) {
    const folder = f.row[4].includes("/") && f.row[2] === "image" && !f.row[5] ? `${f.row[3]}|${f.row[4].slice(0, f.row[4].lastIndexOf("/"))}` : null;
    if (folder) albums.set(folder, [...(albums.get(folder) ?? []), f]);
    else files.push(f);
  }
  for (const group of albums.values()) {
    if (group.length < ALBUM_MIN) {
      files.push(...group);
      continue;
    }
    group.sort((a, b) => naturally(a.row[4], b.row[4]));
    const { place, row } = group[0];
    const folderPath = `${row[0].split(" / ").slice(0, -1).join(" / ")} / image`;
    files.push({ place, name: readableName(folderPath, place), row: [row[0], row[1], "album", row[3], group.map((g) => g.row[4]), 0] });
  }

  const rows = files.map(({ row, place, name }) => {
    const topic = topicFolder(row[0]);
    const note = topic && !name.toLowerCase().includes(topic.toLowerCase()) ? topic : null;
    return [name, place.shelf, place.unit ?? 0, place.test ?? 0, (place.year ?? 0) * 100 + (place.month ?? 0), row[2], row[3], row[4], row[5], note];
  });
  const shelf = (r) => SHELVES.indexOf(r[1]);
  rows.sort(
    (a, b) => shelf(a) - shelf(b) || (a[1] === "endsem" ? b[4] - a[4] : 0) || (a[2] || 9) - (b[2] || 9) || (a[2] ? 0 : (a[3] || 9) - (b[3] || 9)) || naturally(a[0], b[0])
  );
  // Two different files can still end up with one name.
  const used = new Map();
  for (const r of rows) {
    const key = `${r[1]}|${r[2]}|${r[3]}|${r[0].toLowerCase()}`;
    const n = (used.get(key) ?? 0) + 1;
    used.set(key, n);
    if (n > 1) r[0] = `${r[0]} (${n})`;
  }
  return rows;
}

for (const s of subjects) {
  Object.assign(s, subjectName(s.slug, s.name, s.aliases));
  s.items = shelve(s.items, wordsOf(s.name, s.short, s.aliases));
  s.strategies = s.strategies.map((t) => {
    const link = typeof t === "string" && t.startsWith("{") ? JSON.parse(t) : t;
    return typeof link === "string" ? { name: link, url: null } : { name: link.name, url: isWeb(link.url) ? link.url : null };
  });
}
subjects.sort((a, b) => (a.semesters[0] ?? 9) - (b.semesters[0] ?? 9) || naturally(a.name, b.name));

const out = { updated: hub.updated, index: "https://github.com/Marzykun/srm-notes", sources: hub.sources, subjects };
writeFileSync(here("../apps/web/src/data/srm_study_library.json"), JSON.stringify(out));

const all = subjects.flatMap((s) => s.items);
const tally = Object.fromEntries(SHELVES.map((k) => [k, all.filter((r) => r[1] === k).length]));
console.log(`${subjects.length} subjects, ${all.length} entries, ${copies} copies removed, ${moved} moved, ${all.filter((r) => r[5] === "album").length} albums`);
console.log(tally, `notes with a unit or test: ${all.filter((r) => r[1] === "notes" && (r[2] || r[3])).length}`);
