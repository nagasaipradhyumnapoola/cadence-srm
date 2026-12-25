import { getTodayIsoIST } from "./calendar";

export interface QuickTask {
  title: string;
  /** ISO time, or null when no date was given. */
  dueAt: string | null;
  courseCode: string | null;
  important: boolean;
}

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_PATTERN = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Reads a task typed in one line, such as "DBMS assignment tomorrow 5pm #21CSC205P !".
 * Times are Indian time. A date without a time is due at 23:59.
 */
export function parseQuickTask(input: string, now: Date = new Date()): QuickTask {
  let text = ` ${input.trim()} `;
  const today = getTodayIsoIST(now);
  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(text);
    if (m) text = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`;
    return m;
  };

  const important = Boolean(take(/\s!+(?=\s)/));
  const course = take(/\s#([a-z0-9]{3,12})(?=\s)/i)?.[1]?.toUpperCase() ?? null;

  let date: string | null = null;
  let time: string | null = null;

  let m: RegExpExecArray | null;
  if ((m = take(/\s(?:at |by )?(\d{1,2})(?::(\d{2}))?\s?(am|pm)(?=\s)/i)) && Number(m[1]) >= 1 && Number(m[1]) <= 12 && Number(m[2] ?? 0) < 60) {
    const hour = (Number(m[1]) % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0);
    time = `${String(hour).padStart(2, "0")}:${m[2] ?? "00"}`;
  } else if ((m = take(/\s(?:at |by )?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/i))) {
    time = `${m[1].padStart(2, "0")}:${m[2]}`;
  }

  if (take(/\s(?:by |on |due )?today(?=\s)/i)) date = today;
  else if (take(/\s(?:by |due )?tonight(?=\s)/i)) {
    date = today;
    time ??= "21:00";
  } else if (take(/\s(?:by |on |due )?(?:tomorrow|tmrw|tmr)(?=\s)/i)) date = addDays(today, 1);
  else if ((m = take(/\s(?:due )?in (\d{1,3}) (day|week)s?(?=\s)/i))) date = addDays(today, Number(m[1]) * (m[2].toLowerCase() === "week" ? 7 : 1));
  else if (
    (m = take(new RegExp(`\\s(?:by |on |due )?(\\d{1,2})(?:st|nd|rd|th)? (${MONTH_PATTERN})(?=\\s)`, "i"))) ||
    (m = take(new RegExp(`\\s(?:by |on |due )?(${MONTH_PATTERN}) (\\d{1,2})(?:st|nd|rd|th)?(?=\\s)`, "i")))
  ) {
    const dayFirst = /^\d/.test(m[1]);
    const day = Number(dayFirst ? m[1] : m[2]);
    const month = MONTHS.indexOf((dayFirst ? m[2] : m[1]).slice(0, 3).toLowerCase());
    const year = Number(today.slice(0, 4));
    const build = (y: number) => `${y}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    // A date that has passed this year means next year.
    const pick = build(year) < today ? build(year + 1) : build(year);
    const check = new Date(`${pick}T00:00:00Z`);
    if (!Number.isNaN(check.getTime()) && check.toISOString().slice(0, 10) === pick) date = pick;
    else return { title: input.trim(), dueAt: null, courseCode: course, important };
  } else if ((m = take(/\s(?:by |on |due |next )?(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?(?=\s)/i))) {
    const target = DAYS.findIndex((d) => d.startsWith(m![1].slice(0, 3).toLowerCase()));
    const current = new Date(`${today}T00:00:00Z`).getUTCDay();
    date = addDays(today, (target - current + 7) % 7 || 7);
  }

  if (time && !date) {
    // "at 5pm" means the next 5pm.
    date = Date.parse(`${today}T${time}:00+05:30`) > now.getTime() ? today : addDays(today, 1);
  }
  const title = text.replace(/\s+/g, " ").trim();
  return {
    title: title || input.trim(),
    dueAt: date ? new Date(`${date}T${time ?? "23:59"}:00+05:30`).toISOString() : null,
    courseCode: course,
    important,
  };
}
