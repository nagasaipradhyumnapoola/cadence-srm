/**
 * Turns tables a student copied from SRM Academia or the Student Portal into Cadence records.
 *
 * Input is plain text grids (rows of cells). Nothing here fetches, logs in to, or automates a portal:
 * SRM prohibits automated extraction from the Student Portal, so the student copies their own page.
 *
 * Tables are recognised by header names. Registration number, name, and phone are never read.
 */

export type PortalGrid = string[][];

export type PortalSection = "timetable" | "attendance" | "marks" | "exam" | "course_status";

export interface PortalEnrollment {
  term: string;
  course_code: string;
  course_title: string;
  slot_label: string;
  room: string | null;
  course_type: string | null;
  credits: number | null;
  faculty_name: string | null;
}

export interface PortalRecord {
  record_type: "attendance" | "marks" | "exam" | "course_status";
  term: string | null;
  course_code: string;
  title: string;
  metric_value: number | null;
  metric_max: number | null;
  percentage: number | null;
  grade: string | null;
  exam_date: string | null;
  start_time: string | null;
  end_time: string | null;
  hall: string | null;
  metadata: Record<string, string | number | null>;
}

export interface PortalProfile {
  program?: string;
  department?: string;
  specialization?: string;
  semester?: number;
  section?: string;
  batch?: 1 | 2;
}

export interface PortalParseResult {
  sections: PortalSection[];
  profile: PortalProfile;
  enrollments: PortalEnrollment[];
  records: PortalRecord[];
  /** Rows that looked like course rows but could not be read safely. */
  skipped: number;
}

const HEADER_ALIASES = {
  serial: ["s.no", "s.no.", "s. no", "s. no.", "sl.no", "sl.no.", "sno"],
  code: ["course code", "subject code", "code"],
  title: ["course title", "subject description", "description", "course name"],
  credit: ["credit", "credits"],
  regn: ["regn. type", "regn.type", "registration type"],
  category: ["category", "course category"],
  courseType: ["course type"],
  faculty: ["faculty name", "faculty"],
  slot: ["slot"],
  room: ["room no.", "room no", "room"],
  year: ["academic year"],
  conducted: ["hours conducted", "max. hours", "max hours"],
  absent: ["hours absent", "absent hours"],
  attended: ["att. hours", "attended hours", "hours attended"],
  percent: ["attn %", "attn%", "attendance %", "total percentage", "average %"],
  tests: ["test performance"],
  markPair: ["mark / max. mark", "mark/max. mark", "mark / max mark"],
  session: ["date & session", "date and session"],
  hall: ["hall no.", "hall no"],
  seat: ["seat no.", "seat no"],
  sem: ["sem/year/trim", "semester"],
  grade: ["grade"],
  completed: ["completed month & year", "completed month and year"],
  attempts: ["no. of attempts", "no of attempts"],
} as const;

type HeaderKey = keyof typeof HEADER_ALIASES;

const HEADER_LOOKUP = new Map<string, HeaderKey>(
  (Object.entries(HEADER_ALIASES) as Array<[HeaderKey, readonly string[]]>).flatMap(([key, names]) =>
    names.map((name): [string, HeaderKey] => [name, key])
  )
);

const COURSE_CODE = /\b(\d{2}[A-Z]{2,5}\d{3,4}[A-Z]{0,2})\b/;
const BLANKS = new Set(["", "-", "- -", "--", "—", "–", "n/a", "nil"]);
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function clean(value: string | undefined): string {
  return (value ?? "").replace(/[\s\u00a0]+/g, " ").trim();
}

function orNull(value: string | undefined): string | null {
  const text = clean(value);
  return BLANKS.has(text.toLowerCase()) ? null : text;
}

function headerKey(value: string): HeaderKey | undefined {
  return HEADER_LOOKUP.get(clean(value).toLowerCase().replace(/:$/, ""));
}

function toNumber(value: string | undefined): number | null {
  const text = clean(value).replace(/%$/, "").trim();
  return /^\d{1,6}(\.\d{1,6})?$/.test(text) ? Number(text) : null;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

interface LocatedTable {
  columns: Partial<Record<HeaderKey, number>>;
  rows: string[][];
}

/**
 * Finds the header row, then returns data rows. Academia emits some tables with every
 * cell inside a single row, so over-long rows are cut back to the header width.
 */
function locate(grid: PortalGrid): LocatedTable | null {
  for (let i = 0; i < Math.min(grid.length, 12); i++) {
    const row = grid[i];
    if (row.filter((value) => headerKey(value)).length < 3) continue;

    // A course code beside the headers means data was flattened into this same row.
    const flattened = row.some((value) => COURSE_CODE.test(clean(value)));
    let width = row.length;
    if (flattened) {
      width = 0;
      while (width < row.length && headerKey(row[width])) width++;
      if (width < 3) continue;
    }

    const columns: LocatedTable["columns"] = {};
    for (let c = 0; c < width; c++) {
      const key = headerKey(row[c]);
      if (key && columns[key] === undefined) columns[key] = c;
    }
    if (columns.code === undefined) continue;

    const rows: string[][] = [];
    for (const source of [row.slice(width), ...grid.slice(i + 1)]) {
      const isFlattened = source.length >= width * 2 && source.length % width === 0;
      if (flattened || isFlattened) {
        for (let start = 0; start < source.length; start += width) rows.push(source.slice(start, start + width));
      } else {
        rows.push(source);
      }
    }
    return { columns, rows };
  }
  return null;
}

function parseTerm(value: string | undefined, fallback: string): string {
  const match = /(20\d{2})\s*-\s*(\d{2})\s*-?\s*(odd|even)/i.exec(clean(value));
  return match ? `${match[1]}-${match[2]}-${match[3].toLowerCase()}` : fallback;
}

function parseFaculty(value: string | undefined): string | null {
  // Academia prints "Dr. Name (102345)"; drop the staff number.
  const name = clean(value).replace(/\s*\(\d+\)\s*$/, "").trim();
  if (!name || name.length > 125 || name.includes("@") || /\d{3,}/.test(name)) return null;
  return BLANKS.has(name.toLowerCase()) ? null : name;
}

function parseClock(value: string, afternoon: boolean, after?: number): number | null {
  const [h, m] = value.split(":").map(Number);
  if (h < 1 || h > 23 || m > 59) return null;
  let minutes = h * 60 + m;
  if (h < 12 && (afternoon || (after !== undefined && minutes <= after))) minutes += 720;
  return minutes >= 360 && minutes <= 1320 ? minutes : null;
}

function parseExamSession(value: string) {
  const match =
    /^(\d{1,2})-([A-Z]{3})-(20\d{2})\s+(FN|AN)\s*\(\s*(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\s*\)$/i.exec(clean(value));
  if (!match) return null;
  const month = MONTHS.indexOf(match[2].toLowerCase()) + 1;
  const day = Number(match[1]);
  const year = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (month === 0 || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;

  const afternoon = match[4].toUpperCase() === "AN";
  const start = parseClock(match[5], afternoon);
  const end = start === null ? null : parseClock(match[6], afternoon, start);
  if (start === null || end === null || end <= start || end - start > 420) return null;
  return {
    exam_date: `${year}-${pad(month)}-${pad(day)}`,
    start_time: `${pad(Math.floor(start / 60))}:${pad(start % 60)}`,
    end_time: `${pad(Math.floor(end / 60))}:${pad(end % 60)}`,
    session: match[4].toUpperCase(),
  };
}

function parseMonth(value: string | undefined): string | null {
  const match = /^([A-Za-z]{3})[a-z]*\s*-\s*(20\d{2})$/.exec(clean(value));
  const month = match ? MONTHS.indexOf(match[1].toLowerCase()) + 1 : 0;
  return match && month > 0 ? `${match[2]}-${pad(month)}` : null;
}

function record(
  type: PortalRecord["record_type"],
  code: string,
  title: string,
  values: Partial<PortalRecord>
): PortalRecord {
  return {
    record_type: type,
    term: null,
    course_code: code,
    title,
    metric_value: null,
    metric_max: null,
    percentage: null,
    grade: null,
    exam_date: null,
    start_time: null,
    end_time: null,
    hall: null,
    metadata: {},
    ...values,
  };
}

/** Identity of a record across syncs, so a changed mark updates its row instead of adding one. */
export function portalRecordKey(r: {
  record_type: string;
  course_code?: string | null;
  metadata?: Record<string, unknown> | null;
}): string {
  const meta = r.metadata ?? {};
  const code = r.course_code?.toUpperCase() ?? "";
  switch (r.record_type) {
    case "attendance":
      return ["attendance", code, meta.category ?? ""].join("|");
    case "marks":
      return ["marks", code, meta.assessment ?? "Internal total", meta.course_type ?? ""].join("|");
    case "course_status":
      return ["course_status", code, meta.completed_month ?? ""].join("|");
    default:
      return [r.record_type, code].join("|");
  }
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function parseProfile(grid: PortalGrid): PortalProfile {
  const profile: PortalProfile = {};
  for (const row of grid) {
    for (let c = 0; c + 1 < row.length; c++) {
      const label = clean(row[c]).toLowerCase();
      if (!label.endsWith(":")) continue;
      const value = orNull(row[c + 1]);
      if (!value || value.endsWith(":") || value.length > 160) continue;

      if (label === "program:") profile.program = value;
      else if (label === "specialization:") profile.specialization = value;
      else if (label === "semester:") {
        const n = toNumber(value);
        if (n !== null && Number.isInteger(n) && n >= 1 && n <= 8) profile.semester = n;
      } else if (label === "department:") {
        // "Computer Science and Engineering-(D1 Section)"
        const section = /\(?\s*([A-Z]{0,2}\d{0,2})\s+Section\s*\)?/i.exec(value);
        if (section?.[1]) profile.section = section[1].toUpperCase();
        const name = value.replace(/\s*-?\s*\(?\s*[A-Z]{0,2}\d{0,2}\s+Section\s*\)?\s*$/i, "").trim();
        if (name) profile.department = name;
      } else if (label === "batch:" || label === "combo / batch:" || label === "combo/batch:") {
        // "2/1" is combo 2, batch 1
        const batch = Number(value.split("/").pop());
        if (batch === 1 || batch === 2) profile.batch = batch;
      }
    }
  }
  return profile;
}

const TEST_SCORE = /([A-Z][A-Z0-9 -]*?)\s*\/\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?|Abs(?:ent)?)(?=\s|$)/gi;

export function parsePortalGrids(grids: PortalGrid[], defaultTerm: string): PortalParseResult {
  const sections = new Set<PortalSection>();
  const enrollments = new Map<string, PortalEnrollment>();
  const records = new Map<string, PortalRecord>();
  const profile: PortalProfile = {};
  let skipped = 0;

  const add = (r: PortalRecord) => records.set(portalRecordKey(r), r);

  const located = grids.map((grid) => ({ grid, table: locate(grid) }));

  // Marks tables carry no course title, so learn titles from every other table first.
  const titles = new Map<string, string>();
  for (const { table } of located) {
    if (!table || table.columns.title === undefined) continue;
    for (const row of table.rows) {
      const code = COURSE_CODE.exec(clean(row[table.columns.code!]).toUpperCase())?.[1];
      const title = orNull(row[table.columns.title]);
      if (code && title) titles.set(code, title);
    }
  }

  for (const { grid, table } of located) {
    if (!table) {
      Object.assign(profile, parseProfile(grid));
      continue;
    }
    const col = table.columns;
    const cell = (row: string[], key: HeaderKey) => (col[key] === undefined ? undefined : row[col[key]!]);

    const kind: PortalSection | null =
      col.session !== undefined
        ? "exam"
        : col.conducted !== undefined && (col.absent !== undefined || col.attended !== undefined)
          ? "attendance"
          : col.tests !== undefined || col.markPair !== undefined
            ? "marks"
            : col.slot !== undefined && col.title !== undefined
              ? "timetable"
              : col.grade !== undefined && col.credit !== undefined
                ? "course_status"
                : null;
    if (!kind) continue;

    for (const row of table.rows) {
      const code = COURSE_CODE.exec(clean(cell(row, "code")).toUpperCase())?.[1];
      if (!code) continue;
      const title = orNull(cell(row, "title")) ?? titles.get(code) ?? code;

      if (kind === "timetable") {
        const slot = orNull(cell(row, "slot"));
        if (!slot) {
          skipped++;
          continue;
        }
        const entry: PortalEnrollment = {
          term: parseTerm(cell(row, "year"), defaultTerm),
          course_code: code,
          course_title: title,
          slot_label: slot.toUpperCase().replace(/-+$/, ""),
          room: orNull(cell(row, "room")),
          course_type: orNull(cell(row, "courseType")),
          credits: toNumber(cell(row, "credit")),
          faculty_name: parseFaculty(cell(row, "faculty")),
        };
        enrollments.set(`${entry.term}|${code}|${entry.slot_label}`, entry);
        sections.add(kind);
        continue;
      }

      if (kind === "attendance") {
        const conducted = toNumber(cell(row, "conducted"));
        const absent = toNumber(cell(row, "absent"));
        const present = toNumber(cell(row, "attended")) ?? (conducted !== null && absent !== null ? conducted - absent : null);
        if (conducted === null || present === null || present < 0 || present > conducted) {
          skipped++;
          continue;
        }
        add(
          record("attendance", code, title, {
            metric_value: present,
            metric_max: conducted,
            // No classes held yet is "no data", not 0%.
            percentage: conducted === 0 ? null : (toNumber(cell(row, "percent")) ?? round1((present / conducted) * 100)),
            metadata: { category: orNull(cell(row, "category")) },
          })
        );
        sections.add(kind);
        continue;
      }

      if (kind === "marks") {
        const pair = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(clean(cell(row, "markPair")));
        const tests = pair
          ? [{ name: "Internal total", max: Number(pair[2]), score: Number(pair[1]) as number | null }]
          : Array.from(clean(cell(row, "tests")).matchAll(TEST_SCORE), (m) => ({
              name: clean(m[1]).toUpperCase(),
              max: Number(m[2]),
              score: /^abs/i.test(m[3]) ? null : Number(m[3]),
            }));
        for (const test of tests) {
          if (test.max <= 0 || (test.score !== null && test.score > test.max)) {
            skipped++;
            continue;
          }
          add(
            record("marks", code, title, {
              metric_value: test.score,
              metric_max: test.max,
              percentage: test.score === null ? null : round1((test.score / test.max) * 100),
              metadata: {
                assessment: test.name,
                course_type: orNull(cell(row, "courseType")),
                ...(test.score === null ? { status: "absent" } : {}),
              },
            })
          );
          sections.add(kind);
        }
        continue;
      }

      if (kind === "exam") {
        const raw = orNull(cell(row, "session"));
        const session = raw ? parseExamSession(raw) : null;
        if (raw && !session) {
          skipped++;
          continue;
        }
        add(
          record("exam", code, title, {
            exam_date: session?.exam_date ?? null,
            start_time: session?.start_time ?? null,
            end_time: session?.end_time ?? null,
            hall: orNull(cell(row, "hall")),
            metadata: { session: session?.session ?? null, seat: orNull(cell(row, "seat")) },
          })
        );
        sections.add(kind);
        continue;
      }

      add(
        record("course_status", code, title, {
          metric_value: toNumber(cell(row, "credit")),
          grade: orNull(cell(row, "grade")),
          metadata: {
            course_category: orNull(cell(row, "category")),
            completed_month: parseMonth(cell(row, "completed")),
            attempts: toNumber(cell(row, "attempts")),
          },
        })
      );
      sections.add("course_status");
    }
  }

  return {
    sections: Array.from(sections),
    profile,
    enrollments: Array.from(enrollments.values()),
    records: Array.from(records.values()),
    skipped,
  };
}
