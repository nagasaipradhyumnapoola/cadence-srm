import {
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  Clock,
  Compass,
  Download,
  GraduationCap,
  Handshake,
  Link2,
  NotebookPen,
  Settings,
  Sparkles,
  Sun,
  Timer,
  Upload,
  Users,
  CalendarClock,
  type LucideIcon,
} from "lucide-react";

export interface NavPage {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Extra words people type when they look for this page. */
  keywords?: string;
}

export interface NavArea {
  label: string;
  icon: LucideIcon;
  pages: NavPage[];
}

/** Five areas. Phones show the first four as tabs, and Ask sits behind the sun button with search. */
export const NAV_AREAS: NavArea[] = [
  { label: "Today", icon: Sun, pages: [{ href: "/today", label: "Today", icon: Sun, keywords: "home next class now" }] },
  {
    label: "Study",
    icon: BookOpen,
    pages: [
      { href: "/study", label: "Library", icon: BookOpen, keywords: "notes pyq papers books pdf question" },
      { href: "/academics", label: "Courses", icon: GraduationCap, keywords: "marks attendance sgpa cgpa curriculum timetable" },
      { href: "/notes", label: "My notes", icon: NotebookPen, keywords: "write" },
      { href: "/focus", label: "Focus", icon: Timer, keywords: "pomodoro timer study" },
    ],
  },
  {
    label: "Plan",
    icon: CalendarDays,
    pages: [
      { href: "/calendar", label: "Calendar", icon: CalendarDays, keywords: "day order holiday" },
      { href: "/tasks", label: "Tasks", icon: CheckSquare, keywords: "todo assignment deadline" },
      { href: "/exams", label: "Exams", icon: ClipboardList, keywords: "ct cycle test internal class rep date" },
      { href: "/discover", label: "Events", icon: Compass, keywords: "hackathon fest discover" },
    ],
  },
  {
    label: "Meet",
    icon: Handshake,
    pages: [
      { href: "/meetings", label: "Meetings", icon: CalendarClock },
      { href: "/scheduling", label: "Booking links", icon: Link2, keywords: "schedule share" },
      { href: "/contacts", label: "Contacts", icon: Users },
      { href: "/availability", label: "Free hours", icon: Clock, keywords: "availability" },
    ],
  },
  { label: "Ask", icon: Sparkles, pages: [{ href: "/assistant", label: "Ask Cadence", icon: Sparkles, keywords: "ai chat assistant results" }] },
];

export const MENU_PAGES: NavPage[] = [
  { href: "/connect", label: "Import from SRM", icon: Upload, keywords: "academia student portal sync evarsity" },
  { href: "/notifications", label: "Notifications", icon: Bell, keywords: "activity updates" },
  { href: "/settings", label: "Settings", icon: Settings, keywords: "profile" },
  { href: "/downloads", label: "Get the apps", icon: Download, keywords: "apk android windows" },
];

export const ASK_AREA = NAV_AREAS[NAV_AREAS.length - 1];

export function isOnPage(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function areaForPath(pathname: string): NavArea | undefined {
  return NAV_AREAS.find((area) => area.pages.some((p) => isOnPage(pathname, p.href)));
}
