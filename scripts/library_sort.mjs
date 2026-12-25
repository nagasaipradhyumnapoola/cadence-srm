/**
 * Decides where a shared file belongs in the study library and gives it a readable name.
 * The files come from many students' folders, so their own names look like "Theory / Ct2 / qp_1(1)".
 */

const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5 };
const toUnit = (s) => (s ? (ROMAN[s.toLowerCase()] ?? Number(s)) : null);

/** Lower case with separators as spaces, so one set of patterns fits every naming habit. */
export const flat = (s) =>
  s
    .replace(/\b(?:15|17|18|20|21)[A-Z]{2,3}\d{3}[A-Z]?(?![A-Za-z0-9])/gi, " ")
    .replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{16,}\b/gi, " ")
    .toLowerCase()
    .replace(/[_\-–.,()[\]:&+/]+/g, " ")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();

export function findUnit(text) {
  const t = flat(text);
  const m = /\b(?:units?|unt|uni|module?s?|mod|ut)\s+(?:no\s+)?([1-5]|iv|v|i{1,3})\b(?!\s*\d{2})/.exec(t) ?? /\bu\s*([1-5])(?=\s+s\s*\d|$)/.exec(t);
  return toUnit(m?.[1]);
}

export function findTest(text) {
  const m = /\b(?:ct|cts|cycle test|cla ?t?|class test|internal|ca)\s*(?:no\s*)?([1-3]|i{1,3})\b/.exec(flat(text));
  return toUnit(m?.[1]);
}

export function findDate(text) {
  const t = flat(text);
  const year = /\b(20(?:0[5-9]|1\d|2\d))\b/.exec(t)?.[1];
  const month = /\b(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\b/.exec(t)?.[1];
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  return { year: year ? Number(year) : null, month: month ? months.indexOf(month.slice(0, 3)) + 1 : null };
}

const LAB = /\b(labs?|laboratory|expts?|exps?|experiments?|viva|elab|e lab|workshop|practicals?|records?|observation|manual)\b/;
const SYLLABUS = /\b(syllabus|lesson plan|course plan|academic plan|pedagogy|sylabus)\b/;
const PROJECT = /\b(projects?|prototype|diary management|bus ticket|phonebook|home automation|movie|food delivery|crossword)\b/;
const ASSIGNMENT = /\b(ass?i?gnments?|assn|homework|classwork|class work|activity)\b/;
const END_SEM = /\b(end\s?sem(?:ester)?|end docs|sem(?:ester)? (?:exam|paper|question|qp|\d{4})|university (?:question )?papers?|final exam|arrear|model (?:exam|paper|qp|question))\b/;
const QUESTIONS = /\b(question ?banks?|q ?banks?|qbs?|qbes|mcqs?|multiple choice|important|imps?|tutorials?|tut|practice|practise|worksheets?|work sheet|quiz|exercise|problems?|sums|questions?|solved)\b/;
const NOTES = /\b(notes?|ppts?|power ?points?|slides?|lecture|handwritten|session|s \d+ slo|material)\b/;
const PAPER_FILE = /\b(qp|q p|papers?|set ?[a-f]\b|set [1-9]|answer ?keys?|ans keys?|key|pyqs?|previous year|batch \d|slot [a-f]\d?)\b/;
const PAPER_FOLDER = /\b(qp|pyqs?|papers?|past papers|answer keys?|sets?)\b/;
const PAST = /\b(previous year|prev year|pyqs?|question papers?|past papers?)\b/;
const BANK = /\b(question ?banks?|qbes|tutorials?)\b/;
const SLIDE_FOLDER = /power ?point/;
const SHOW = /\bpresentation$/;
const BOOK = /\b(text ?books?|books?|edition|ebook|reference book)\b/;

/**
 * @param {{path: string, section: string}} file `path` is the student's own folders and file name, split by " / ".
 * @returns {{shelf: string, unit: number|null, test: number|null, year: number|null, month: number|null}}
 */
export function sortFile({ path, section }) {
  const parts = path.split(" / ");
  const file = parts.at(-1);
  const folders = parts.slice(0, -1);
  const f = flat(file);
  const dirs = folders.map(flat);
  const inDirs = (re) => dirs.some((d) => re.test(d));
  const nearest = (find) => find(file) ?? folders.toReversed().map(find).find((n) => n !== null) ?? null;
  const unit = nearest(findUnit);
  const test = nearest(findTest);
  const { year, month } = findDate(file);
  const out = (shelf, extra = {}) => ({ shelf, unit, test, year, month, ...extra });

  if (section === "official") return out("endsem", { unit: null, test: null });
  if (section === "videos") return out("videos");
  if (SYLLABUS.test(f) || inDirs(SYLLABUS)) return out("syllabus", { unit: null, test: null });
  if (PROJECT.test(f) || inDirs(PROJECT) || dirs.some((d) => SHOW.test(d) && !SLIDE_FOLDER.test(d))) return out("projects", { unit: null, test: null });
  if (LAB.test(f) || inDirs(LAB)) return out("lab", { unit: null, test: null });
  if (ASSIGNMENT.test(f) || inDirs(ASSIGNMENT)) return out("assignments");

  const looksLikeNotes = NOTES.test(f) && !PAPER_FILE.test(f);
  const paperPlace = section === "pyqs" && inDirs(PAPER_FOLDER);
  const endSem = END_SEM.test(f) || inDirs(END_SEM);
  if (section === "pyqs" && !looksLikeNotes) {
    if (test && (PAPER_FILE.test(f) || (paperPlace && !unit && !inDirs(BANK)))) return out("ct", { unit: null });
    if (endSem && !/\bimps?\b/.test(f)) return out("endsem", { unit: null, test: null });
    if (!test && !unit && !year && PAST.test(f)) return out("papers");
    if (QUESTIONS.test(f) || inDirs(QUESTIONS)) return out("questions");
    // A dated paper with no test number is an end semester paper in every source used here.
    if (!test && (year && (month || /pyq/.test(f)))) return out("endsem", { unit: null });
    if (!unit && (PAPER_FILE.test(f) || paperPlace)) return out("papers");
  }
  if (!looksLikeNotes && (QUESTIONS.test(f) || inDirs(QUESTIONS)) && !NOTES.test(f)) return out("questions");
  if (BOOK.test(f) && !unit) return out("books", { unit: null, test: null });
  return out("notes");
}

/** Folders that only say what the shelf already says. */
const PLAIN_FOLDER =
  /^(\d+\s*)?(theory|notes?|labs?|laboratory|lab manual|lab experiments|qp|qbs?|qbes|pyqs?|ppts?|power ?point presentation|assignments?|ct|cts|ct papers|question papers?|past papers|papers?|question ?banks?( part a( part)? b)?|lecture notes|handwritten notes|tutorial sheets?( ktr| kattankulathur)?|material|misc|extra|additional( notes)?|images?|pictures|sets?|end ?sem|ktr|record( notes)?|og|imp stuff|imp things|other sources|with answers|answer keys?|mcqs?|syllabus|lesson plan|reference( material)?|questions|experiments?|expts|sem|outputs?|unit wise|smh|a|b)$/;
const UNIT_OR_TEST = /^(?:(?:units?|uni|ut|module?s?|mod)\s*(?:[1-5]|iv|v|i{1,3})(?:\s+(?:[1-5]|iv|v|i{1,3}))?|(?:ct|cla)\s*[1-3](?:\s+(?:ct\s*)?[1-3])?)(\s+(notes?|ppt|qp))?$/;
const isId = (s) => /[0-9a-f]{16,}/i.test(s) || /[A-Za-z0-9+=]{24,}/.test(s);

const ACRONYMS = new Set(
  "CT CLA CLAT QP QB MCQ PYQ PPT SRM KTR OS DBMS SQL CN CC DAA DSA COA AI ML CV SML AML NLP FLA PDA DFA NFA CFG TM ER DDL DML ACID TCP IP UDP HTTP DNS FTP SMTP OSI LAN CPU RAM BST AVL DFS BFS PDE ODE TBVP PQT DM CSE ECE EEE IT DSP LIC AEC VLSI CMOS MOSFET BJT FET SEPM SE UML C PPS OODP STL AC DC EXP KTU GATE ISM NRA NS SDN WMC WC ADE BEE EVS PDF RISC ARM FFT DFT FIR IIR LTI LCD LED LVDT CSMA CD CA IPC GCD LL LR SLR CLR ROM I II III IV V VI".split(" ")
);
const SMALL = new Set("a an and as at by for from in of on or the to with vs using".split(" "));

export function tidyName(text) {
  let s = text
    .replace(/\.(pdf|docx?|pptx?|xlsx?|jpe?g|png|txt)\b(-ocr)?/gi, "")
    .replace(/[_]+/g, " ")
    .replace(/\s*\((\d{1,2}|copy)\)/gi, "")
    .replace(/\s*-\s*copy$/i, "")
    .replace(/\b[0-9a-f]{16,}\b/gi, "")
    .replace(/\b(?:15|17|18|20|21)\s?[A-Z]{2,3}\s?\d{3}(?:\s?[A-Z]\b)?\s*[-–:,]*/gi, "")
    .replace(/\bviden[- ]io[- ]?/gi, "")
    .replace(/\(\s*\)/g, "")
    .replace(/^\s*\d{1,2}[.)]\s*(?=[A-Za-z])/, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–:.,|]+|[\s\-–:.,|]+$/g, "");
  s = s
    .replace(/\b(unit|module)s?\s*[-–:_.]*\s*(iv|v|i{1,3}|\d)(?=\b|[A-Za-z])/gi, (_, w, n) => `${w[0].toUpperCase()}${w.slice(1).toLowerCase()} ${toUnit(n)}`)
    .replace(/\bct\s*[-–:_.]*\s*(iii|ii|i|[1-3])\b/gi, (_, n) => `CT${toUnit(n)}`)
    .replace(/\b(q)\s?\.?\s?(p|b)\b/gi, (_, a, b) => `Q${b.toUpperCase()}`);
  if (!s.includes(" ") && (s.match(/-/g) ?? []).length > 2) s = s.replace(/-+/g, " ");
  const letters = s.replace(/[^A-Za-z]/g, "");
  const shouting = letters.length > 6 && s.replace(/[^A-Z]/g, "").length >= letters.length * 0.7;
  const words = s.split(" ").map((w, i) => {
    const bare = w.replace(/[^A-Za-z]/g, "");
    if (ACRONYMS.has(bare.toUpperCase()) && !(SMALL.has(bare.toLowerCase()) && bare !== bare.toUpperCase()) && (bare.length > 1 || bare === bare.toUpperCase())) return w.toUpperCase();
    if (/^(MCQ|QB|PYQ|PPT)S$/i.test(bare)) return w.toUpperCase().replace(/S(\W*)$/, "s$1");
    if (shouting && bare.length > 1) w = w.toLowerCase();
    return i === 0 ? w.replace(/[a-z]/i, (c) => (/^\W*\d/.test(w) ? c : c.toUpperCase())) : w;
  });
  return words.join(" ").trim();
}

const JUNK = /^(screenshots?|img|image|images|dsc|pxl|whats ?app|scan|scanned|doc ?scanner|cam ?scanner|adobe ?scan|new doc|photo|page|untitled|document|new ?doc|lens)\b/i;
export const isJunkName = (s) => {
  const t = s.replace(/[^A-Za-z]/g, "");
  return JUNK.test(s.trim()) || isId(s.replace(/\s/g, "")) && !/\s\w{4,}\s/.test(s) || t.length < 2;
};

/** The one folder that adds something: "Swathi mam CT2 notes", "Experiment 4", "Fourier series". */
export function topicFolder(path) {
  const folders = path.split(" / ").slice(0, -1);
  const found = folders.toReversed().find((raw) => {
    const t = flat(raw);
    return t && !isId(raw) && !PLAIN_FOLDER.test(t) && !PLAIN_FOLDER.test(t.replace(/^\d+ /, "")) && !UNIT_OR_TEST.test(t) && /[a-z]{2}/.test(t);
  });
  return found ? tidyName(found) : null;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHELF_WORD = { endsem: "End sem paper", ct: "Question paper", papers: "Past paper", questions: "Questions", notes: "Notes", lab: "Lab file", assignments: "Assignment", projects: "Project file", syllabus: "Syllabus", books: "Book", videos: "Video" };

/** A name a student can read in a list, without its folder path. */
export function readableName(path, place) {
  const file = path.split(" / ").at(-1);
  if (place.shelf === "endsem" && place.year && place.month) {
    const code = /\(([0-9]{2}[A-Z]{2,4}[0-9]{3}[A-Z]?)\)/.exec(file)?.[1];
    const extra = /\b(set|slot|batch|key|answers?|solved|notes|solution)\b/i.test(flat(file)) ? ` ${tidyName(file)}` : "";
    return extra.trim() || `${MONTHS[place.month - 1]} ${place.year}${code ? ` (${code})` : ""}`;
  }
  const topic = topicFolder(path);
  const name = tidyName(file);
  const where = place.test && place.shelf === "ct" ? `CT${place.test}` : place.unit ? `Unit ${place.unit}` : place.test ? `CT${place.test}` : null;
  if (isJunkName(name)) {
    const number = /^\D{0,4}(\d{1,3}[A-F]?)\D{0,2}$/i.exec(name)?.[1]?.toUpperCase();
    return [topic ?? [where, SHELF_WORD[place.shelf].toLowerCase()].filter(Boolean).join(" "), number].filter(Boolean).join(" ").replace(/^./, (c) => c.toUpperCase());
  }
  // "Output" or "A2" means little without the folder it sat in.
  const short = name.replace(/[^A-Za-z]/g, "").length < 7 || /^(report|output|answers?|question|theory|example|sample|final|solution|material|part)\b/i.test(name);
  if (short && topic && !flat(name).includes(flat(topic))) return `${topic}: ${name}`;
  if (short && where && !new RegExp(`\\b${where}\\b`, "i").test(name)) return `${where} ${name}`;
  return name;
}

const FILLER = new Set("notes note unit module pdf ppt slides final full complete new updated all sem the and of for in to from ktr srm".split(" "));
const QUESTION_WORDS = new Set("qb question bank banks questions qbank".split(" "));
const singular = (w) => (w.length > 3 ? w.replace(/s$/, "") : w);

/**
 * Drops what the list already shows around a name: the subject, its short name, and the unit.
 * "Operating Systems - Unit 1" becomes "Unit 1 notes", and "SET A - CLA T1 - Answerkey" becomes "CT1 Set A answer key".
 */
export function shortName(name, place, subjectWords) {
  const t = flat(name);
  if (place.shelf === "ct") {
    const set = /\bset\s?([a-f]|[1-9])\b/.exec(t)?.[1] ?? /^(?:ct \d )?([a-f])(?: answer ?key| ak| qp)?$/.exec(t)?.[1];
    const several = (t.match(/\bset\b/g) ?? []).length > 1 || /\bset\s?[a-f]\s(?:and\s)?[a-f]\b/.test(t) || /\b(all|both) sets?\b/.test(t);
    const key = /\b(answer ?keys?|ans keys?|keys?|ak|solutions?|answers?)\b/.test(t);
    const batch = /\bbatch ?(\d)\b/.exec(t)?.[1];
    if (several) return name;
    if (set || (key && t.split(" ").length < 7)) {
      return [`CT${place.test}`, batch && `Batch ${batch}`, set && `Set ${set.toUpperCase()}`, key ? "answer key" : "question paper"].filter(Boolean).join(" ") + (place.year ? `, ${place.year}` : "");
    }
    const bare = t.split(" ").filter((w) => !subjectWords.has(singular(w)) && !/^(ct|cla|clat|t|qp|\d)$/.test(w));
    return bare.length ? name : `CT${place.test} question paper`;
  }
  if (place.shelf === "endsem" && /^(?:\w+ )?(?:end ?sem|qp|p|paper|sem|endsem)? ?(\d{1,2})$/.test(t)) return `End sem paper ${/(\d+)$/.exec(t)[1]}`;
  if (place.shelf !== "notes" && place.shelf !== "questions") return name;

  const left = t.split(" ").filter((w) => !/^([1-5]|[a-z]|iv|i{1,3})$/.test(w) && !FILLER.has(w) && !QUESTION_WORDS.has(w) && !subjectWords.has(singular(w)));
  const where = place.unit ? `Unit ${place.unit}` : place.test ? `CT${place.test}` : null;
  if (!left.length) return place.shelf === "notes" ? [where ?? "Full", "notes"].join(" ") : [where, "question bank"].filter(Boolean).join(" ").replace(/^q/, "Q");
  if (left.every((w) => /^mcqs?$/.test(w))) return [where, "MCQs"].filter(Boolean).join(" ");
  if (!place.unit) return name;
  const rest = name.replace(new RegExp(`^(?:[A-Z]{2,5}\\s*[-–:]*\\s*)?(?:Unit|Module) ${place.unit}(?![0-9a-z])\\s*[-–:,.]*\\s*`), "");
  return rest.replace(/[^A-Za-z]/g, "").length > 4 ? rest.replace(/^[a-z]/, (c) => c.toUpperCase()) : name;
}

export const wordsOf = (name, short, aliases) => new Set(`${flat(name)} ${short ?? ""} ${aliases}`.toLowerCase().split(" ").filter((w) => w && !SMALL.has(w)).map(singular));

const SUBJECT_NAMES = {
  "calculus-and-linear-algebra": ["Calculus and Linear Algebra", "CLA"],
  "fundamental-of-economics-foe": ["Fundamentals of Economics", "FOE"],
  "electromagnetic-thoery-and-interference": ["Electromagnetic Theory and Interference", "EMTI"],
  "foundation-of-data-science-fds": ["Foundations of Data Science", "FDS"],
  "internet-of-things-iot": ["Internet of Things", "IoT"],
  "software-engineering-and-project-management-sepm": ["Software Engineering and Project Management", "SEPM"],
  "data-structures-and-algorithm": ["Data Structures and Algorithms", "DSA"],
  "advance-mobile-communication-systems": ["Advanced Mobile Communication Systems", null],
  "advances-risc-machine": ["Advanced RISC Machines", "ARM"],
  "formal-language-and-automata": ["Formal Language and Automata", "FLA"],
  "physics-mechanics": ["Physics: Mechanics", null],
  "physics-electromagnetic-theory-quantum-mechanics-waves-and-optics": ["Physics: Electromagnetic Theory, Quantum Mechanics, Waves and Optics", null],
  cga: ["Computer Graphics and Animation", "CGA"],
  "previous-year-papers-mixed": ["Mixed past papers", null],
  biology: ["Biology", null],
};

export function subjectName(slug, raw, aliases) {
  const fixed = SUBJECT_NAMES[slug];
  if (fixed) return { name: fixed[0], short: fixed[1] };
  const name = raw
    .replace(/&/g, "and")
    .replace(/\s*\([A-Z]{2,}\)$/, "")
    .split(" ")
    .map((w, i) => (i && SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w))
    .join(" ");
  const first = aliases.split(" ")[0];
  return { name, short: first && first.length <= 5 ? first.toUpperCase() : null };
}

/** Subjects the sources list twice. */
export const SAME_SUBJECT = { "electromagnetic-physics": "physics-electromagnetic-theory-quantum-mechanics-waves-and-optics" };
export const naturally = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;
