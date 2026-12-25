export type LibraryShelf = "endsem" | "ct" | "papers" | "questions" | "notes" | "lab" | "assignments" | "syllabus" | "books" | "projects" | "videos";
export type LibraryKind = "pdf" | "office" | "image" | "album" | "drive" | "folder" | "link";

export interface LibraryItem {
  key: string;
  name: string;
  shelf: LibraryShelf;
  unit: number | null;
  /** Cycle test number, for papers and for notes shared before a test. */
  test: number | null;
  year: number | null;
  kind: LibraryKind;
  /** What the file is, in words: PDF, Slides, 6 pictures. */
  type: string;
  url: string;
  embed: string | null;
  pages?: string[];
  /** The folder it came from, when that says something the name does not. */
  note: string | null;
  source: string;
  sourceUrl: string | null;
}

export interface LibraryHit extends LibraryItem {
  slug: string;
  subject: string;
}

export interface LibraryStrategy {
  name: string;
  url: string | null;
}

export interface LibrarySubjectSummary {
  slug: string;
  name: string;
  short: string | null;
  semesters: number[];
  codes: string[];
  papers: number;
  questions: number;
  notes: number;
  total: number;
}

export interface LibrarySubjectDetail extends LibrarySubjectSummary {
  tip: string | null;
  strategies: LibraryStrategy[];
  items: LibraryItem[];
}
