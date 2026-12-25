/**
 * Cadence — Original Design Tokens & Pet State Definitions
 * Emerald-Teal + Warm Terracotta-Amber + Alabaster/Obsidian (zero Calendly blue).
 */
export const CADENCE_BRAND = {
  name: "Cadence",
  tagline: "Sync people, day orders, and campus life.",
  petDefaultName: "Pip",
  campusDefault: "KTR",
  timezone: "Asia/Kolkata",
  colors: {
    light: {
      bg: "#FAFAF7",
      surface: "#FFFFFF",
      surfaceMuted: "#F2F1EB",
      border: "#E5E3D8",
      text: "#111618",
      textMuted: "#556066",
      primary: "#0D9488",
      primaryHover: "#0F766E",
      primarySoft: "#CCFBF1",
      accent: "#EA580C",
      accentSoft: "#FFEDD5",
      warning: "#D97706",
      danger: "#DC2626",
      success: "#059669",
      unknown: "#64748B",
    },
    dark: {
      bg: "#0B0E10",
      surface: "#12171A",
      surfaceMuted: "#192024",
      border: "#232D33",
      text: "#F3F5F4",
      textMuted: "#92A0A8",
      primary: "#2DD4BF",
      primaryHover: "#14B8A6",
      primarySoft: "#0B3532",
      accent: "#FB923C",
      accentSoft: "#3B1E0E",
      warning: "#FBBF24",
      danger: "#F87171",
      success: "#34D399",
      unknown: "#94A3B8",
    },
  },
} as const;

export type PetMood =
  | "idle"
  | "happy"
  | "focus"
  | "thinking"
  | "urgent"
  | "studying"
  | "sleep"
  | "wave";

export interface PetSnapshot {
  mood: PetMood;
  headline: string;
  subtext: string;
  dayOrder: number | null;
  nextClassInMin: number | null;
  pendingInvites: number;
  attendanceAlertCount: number;
}

export function derivePetMood(input: {
  hourIST: number;
  pendingInvites: number;
  nextClassInMin: number | null;
  attendanceAlertCount: number;
  isAgentRunning?: boolean;
  isStudySession?: boolean;
  dayOrder: number | null;
}): PetSnapshot {
  if (input.isAgentRunning) {
    return {
      mood: "thinking",
      headline: "Agents are working",
      subtext: "Checking SRM records, events & study gaps...",
      dayOrder: input.dayOrder,
      nextClassInMin: input.nextClassInMin,
      pendingInvites: input.pendingInvites,
      attendanceAlertCount: input.attendanceAlertCount,
    };
  }
  if (input.isStudySession) {
    return {
      mood: "studying",
      headline: "Protected study block",
      subtext: "Booking slots paused while you focus.",
      dayOrder: input.dayOrder,
      nextClassInMin: input.nextClassInMin,
      pendingInvites: input.pendingInvites,
      attendanceAlertCount: input.attendanceAlertCount,
    };
  }
  if (input.nextClassInMin !== null && input.nextClassInMin >= 0 && input.nextClassInMin <= 20) {
    return {
      mood: "urgent",
      headline: `Class in ${input.nextClassInMin}m`,
      subtext: "Head out soon — I'll guard your schedule.",
      dayOrder: input.dayOrder,
      nextClassInMin: input.nextClassInMin,
      pendingInvites: input.pendingInvites,
      attendanceAlertCount: input.attendanceAlertCount,
    };
  }
  if (input.hourIST >= 23 || input.hourIST < 6) {
    return {
      mood: "sleep",
      headline: "Night mode",
      subtext: input.dayOrder ? `Tomorrow starts on Day Order ${input.dayOrder}.` : "Quiet hours active. Rest up!",
      dayOrder: input.dayOrder,
      nextClassInMin: input.nextClassInMin,
      pendingInvites: input.pendingInvites,
      attendanceAlertCount: input.attendanceAlertCount,
    };
  }
  if (input.attendanceAlertCount > 0) {
    return {
      mood: "urgent",
      headline: `${input.attendanceAlertCount} attendance alert${input.attendanceAlertCount > 1 ? "s" : ""}`,
      subtext: "Open Academics to review weak margins.",
      dayOrder: input.dayOrder,
      nextClassInMin: input.nextClassInMin,
      pendingInvites: input.pendingInvites,
      attendanceAlertCount: input.attendanceAlertCount,
    };
  }
  if (input.pendingInvites > 0) {
    return {
      mood: "wave",
      headline: `${input.pendingInvites} pending invite${input.pendingInvites > 1 ? "s" : ""}`,
      subtext: "Tap to accept, decline, or reschedule.",
      dayOrder: input.dayOrder,
      nextClassInMin: input.nextClassInMin,
      pendingInvites: input.pendingInvites,
      attendanceAlertCount: input.attendanceAlertCount,
    };
  }
  return {
    mood: "happy",
    headline: input.dayOrder ? `Day Order ${input.dayOrder} · All clear` : "Clear campus day",
    subtext: "Share your booking link or ask Pip anything.",
    dayOrder: input.dayOrder,
    nextClassInMin: input.nextClassInMin,
    pendingInvites: input.pendingInvites,
    attendanceAlertCount: input.attendanceAlertCount,
  };
}
