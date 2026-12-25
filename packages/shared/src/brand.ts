/**
 * Cadence — Design tokens
 * Emerald-Teal + Warm Terracotta-Amber + Alabaster/Obsidian (zero Calendly blue).
 */
export const CADENCE_BRAND = {
  name: "Cadence",
  tagline: "Sync people, day orders, and campus life.",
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
