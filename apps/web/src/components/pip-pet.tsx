"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { Sparkles, Link2, Calendar, Download, X, MessageSquare } from "lucide-react";
import type { PetMood } from "@cadence/shared";
import { cn } from "@/lib/utils";

const PET_THEMES: Record<string, { body: string; belly: string; accent: string; glow: string }> = {
  teal: { body: "#0D9488", belly: "#CCFBF1", accent: "#EA580C", glow: "rgba(13,148,136,0.28)" },
  amber: { body: "#D97706", belly: "#FEF3C7", accent: "#0D9488", glow: "rgba(217,119,6,0.28)" },
  indigo: { body: "#4F46E5", belly: "#E0E7FF", accent: "#F59E0B", glow: "rgba(79,70,229,0.28)" },
  coral: { body: "#E11D48", belly: "#FFE4E6", accent: "#14B8A6", glow: "rgba(225,29,72,0.25)" },
};

export function PipAvatar({
  mood = "happy",
  theme = "teal",
  size = 64,
  className,
}: {
  mood?: PetMood;
  theme?: string;
  size?: number;
  className?: string;
}) {
  const palette = PET_THEMES[theme] ?? PET_THEMES.teal;
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    if (mood === "sleep") return;
    const id = setInterval(() => {
      setBlink(true);
      setTimeout(() => setBlink(false), 150);
    }, 3800 + Math.floor(Math.random() * 1400));
    return () => clearInterval(id);
  }, [mood]);

  const bounceAnim =
    mood === "urgent"
      ? { y: [0, -6, 0], rotate: [0, -4, 4, 0] }
      : mood === "thinking"
        ? { y: [0, -3, 0], scale: [1, 1.03, 1] }
        : mood === "sleep"
          ? { y: [0, 2, 0], scaleY: [1, 0.96, 1] }
          : { y: [0, -4, 0] };

  return (
    <motion.div
      className={cn("relative inline-flex select-none items-center justify-center", className)}
      style={{ width: size, height: size }}
      animate={bounceAnim}
      transition={{
        duration: mood === "urgent" ? 1.1 : mood === "sleep" ? 3.8 : 2.8,
        repeat: Infinity,
        ease: "easeInOut",
      }}
    >
      {/* Thinking / urgent ambient halo */}
      {(mood === "thinking" || mood === "urgent") && (
        <motion.span
          className="absolute inset-0 rounded-full"
          style={{ backgroundColor: mood === "urgent" ? "rgba(234,88,12,0.22)" : palette.glow }}
          animate={{ scale: [0.95, 1.24, 0.95], opacity: [0.6, 0.15, 0.6] }}
          transition={{ duration: mood === "urgent" ? 1.2 : 1.9, repeat: Infinity }}
        />
      )}

      <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={`Pip companion pet (${mood})`}>
        {/* Soft drop shadow */}
        <ellipse cx="50" cy="89" rx="26" ry="5" fill="rgba(15,23,42,0.14)" />

        {/* Geometric scholar-owl/cat ear tufts */}
        <motion.path
          d="M27 36 L20 14 L42 26 Z"
          fill={palette.body}
          animate={mood === "wave" || mood === "happy" ? { rotate: [0, -6, 0] } : {}}
          style={{ transformOrigin: "30px 30px" }}
          transition={{ duration: 2.2, repeat: Infinity }}
        />
        <motion.path
          d="M73 36 L80 14 L58 26 Z"
          fill={palette.body}
          animate={mood === "wave" || mood === "happy" ? { rotate: [0, 6, 0] } : {}}
          style={{ transformOrigin: "70px 30px" }}
          transition={{ duration: 2.2, repeat: Infinity, delay: 0.2 }}
        />

        {/* Inner ear tint */}
        <path d="M27 31 L24 19 L36 27 Z" fill={palette.belly} opacity="0.65" />
        <path d="M73 31 L76 19 L64 27 Z" fill={palette.belly} opacity="0.65" />

        {/* Squircle plump body */}
        <rect x="18" y="24" width="64" height="58" rx="28" fill={palette.body} />
        {/* Belly crest */}
        <ellipse cx="50" cy="64" rx="22" ry="15" fill={palette.belly} />

        {/* Eyes */}
        {mood === "sleep" || blink ? (
          <>
            <path d="M33 49 Q39 53 45 49" stroke="#0F172A" strokeWidth="3.2" strokeLinecap="round" fill="none" />
            <path d="M55 49 Q61 53 67 49" stroke="#0F172A" strokeWidth="3.2" strokeLinecap="round" fill="none" />
          </>
        ) : mood === "happy" || mood === "wave" ? (
          <>
            <circle cx="39" cy="48" r="5.5" fill="#0F172A" />
            <circle cx="61" cy="48" r="5.5" fill="#0F172A" />
            <circle cx="41" cy="46" r="2" fill="#FFFFFF" />
            <circle cx="63" cy="46" r="2" fill="#FFFFFF" />
          </>
        ) : mood === "thinking" ? (
          <>
            <circle cx="39" cy="48" r="5.5" fill="#0F172A" />
            <circle cx="61" cy="48" r="5.5" fill="#0F172A" />
            <circle cx="41" cy="45" r="2" fill="#FFFFFF" />
            <circle cx="63" cy="45" r="2" fill="#FFFFFF" />
          </>
        ) : (
          <>
            <ellipse cx="39" cy="48" rx="5.2" ry="5.8" fill="#0F172A" />
            <ellipse cx="61" cy="48" rx="5.2" ry="5.8" fill="#0F172A" />
            <circle cx="41" cy="46" r="1.8" fill="#FFFFFF" />
            <circle cx="63" cy="46" r="1.8" fill="#FFFFFF" />
          </>
        )}

        {/* Tiny beak / smile */}
        <path d="M46 55 L50 60 L54 55 Z" fill={palette.accent} />

        {/* Rosy cheeks */}
        <ellipse cx="29" cy="55" rx="4.5" ry="2.6" fill={palette.accent} opacity="0.32" />
        <ellipse cx="71" cy="55" rx="4.5" ry="2.6" fill={palette.accent} opacity="0.32" />

        {/* Wave wing */}
        {mood === "wave" && (
          <motion.ellipse
            cx="84"
            cy="52"
            rx="7"
            ry="11"
            fill={palette.body}
            style={{ transformOrigin: "78px 58px" }}
            animate={{ rotate: [0, -28, 12, -24, 0] }}
            transition={{ duration: 1.2, repeat: Infinity }}
          />
        )}

        {/* Study book badge */}
        {mood === "studying" && (
          <g transform="translate(36, 67)">
            <rect x="0" y="0" width="28" height="12" rx="3" fill={palette.accent} />
            <line x1="14" y1="0" x2="14" y2="12" stroke="#FFFFFF" strokeWidth="1.8" />
          </g>
        )}

        {/* Orbiting spark dot */}
        <motion.circle
          cx="82"
          cy="22"
          r="5"
          fill={palette.accent}
          animate={{ y: [0, -5, 0], scale: [1, 1.25, 1] }}
          transition={{ duration: 1.8, repeat: Infinity }}
        />

        {/* Sleep Zzz */}
        {mood === "sleep" && (
          <motion.text
            x="76"
            y="24"
            fontSize="13"
            fontWeight="700"
            fill={palette.accent}
            animate={{ y: [26, 14, 26], opacity: [0.3, 1, 0.3] }}
            transition={{ duration: 2.5, repeat: Infinity }}
          >
            z
          </motion.text>
        )}
      </svg>
    </motion.div>
  );
}

/**
 * Floating interactive Pip companion dock available across the web app.
 */
export function PipDock({
  handle,
  petName = "Pip",
  theme = "teal",
}: {
  handle?: string;
  petName?: string;
  theme?: string;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<{
    mood: PetMood;
    headline: string;
    subtext: string;
    dayOrder: number | null;
  }>({
    mood: "happy",
    headline: "Cadence ready",
    subtext: "Click to open quick actions.",
    dayOrder: null,
  });

  useEffect(() => {
    let active = true;
    fetch("/api/v1/pet/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d) return;
        setStatus({
          mood: d.mood ?? "happy",
          headline: d.headline ?? "Ready",
          subtext: d.subtext ?? "",
          dayOrder: d.dayOrder ?? null,
        });
      })
      .catch(() => {});
    const iv = setInterval(() => {
      fetch("/api/v1/pet/status")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (active && d) setStatus({ mood: d.mood, headline: d.headline, subtext: d.subtext, dayOrder: d.dayOrder });
        })
        .catch(() => {});
    }, 60000);
    return () => {
      active = false;
      clearInterval(iv);
    };
  }, []);

  return (
    <div className="fixed bottom-20 left-4 z-[60] md:bottom-5 md:left-auto md:right-5">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            className="mb-3 w-72 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <PipAvatar mood={status.mood} theme={theme} size={42} />
                <div>
                  <p className="text-sm font-bold text-[var(--text)]">{petName}</p>
                  <p className="text-[11px] font-medium text-[var(--primary)]">{status.headline}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close Pip companion"
                onClick={() => setOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)]">{status.subtext}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link
                href="/assistant"
                onClick={() => setOpen(false)}
                className="flex items-center gap-1.5 rounded-xl bg-[var(--primary-soft)] px-3 py-2 text-xs font-semibold text-[var(--primary)] transition-transform hover:scale-[1.02]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Ask Pip
              </Link>
              <Link
                href="/calendar"
                onClick={() => setOpen(false)}
                className="flex items-center gap-1.5 rounded-xl bg-[var(--surface-muted)] px-3 py-2 text-xs font-semibold text-[var(--text)] transition-transform hover:scale-[1.02]"
              >
                <Calendar className="h-3.5 w-3.5" />
                Day Order
              </Link>
              {handle && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(`${window.location.origin}/u/${handle}`);
                    setOpen(false);
                  }}
                  className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--surface-muted)] px-3 py-2 text-xs font-semibold text-[var(--text)] transition-transform hover:scale-[1.02]"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Copy Link
                </button>
              )}
              <Link
                href="/downloads"
                onClick={() => setOpen(false)}
                className="flex items-center gap-1.5 rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent)] transition-transform hover:scale-[1.02]"
              >
                <Download className="h-3.5 w-3.5" />
                Desktop Pet
              </Link>
            </div>
            <Link
              href="/contacts"
              onClick={() => setOpen(false)}
              className="mt-2 flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            >
              <MessageSquare className="h-3 w-3" />
              Message a teammate
            </Link>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        whileHover={{ scale: 1.07 }}
        whileTap={{ scale: 0.94 }}
        onClick={() => setOpen((o) => !o)}
        aria-label={`Open ${petName} companion`}
        className="flex cursor-pointer items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] p-1.5 pr-3.5 shadow-xl"
      >
        <PipAvatar mood={status.mood} theme={theme} size={38} />
        <div className="hidden text-left sm:block">
          <p className="text-[11px] font-bold leading-tight text-[var(--text)]">{petName}</p>
          <p className="font-mono-tabular text-[10px] leading-tight text-[var(--primary)]">
            {status.dayOrder ? `DO ${status.dayOrder}` : status.mood}
          </p>
        </div>
      </motion.button>
    </div>
  );
}
