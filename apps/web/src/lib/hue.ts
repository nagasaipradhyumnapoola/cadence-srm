import type { CSSProperties } from "react";

const HUES = ["#47f55a", "#8f8dff", "#ffe14d", "#ff8ae2", "#5cc8ff", "#ff8f6b", "#c9f24b", "#c79bff"];

/** One subject keeps one colour on every page, so a class, its exam and its attendance are easy to connect. */
export function hueFor(name: string | null | undefined): string {
  const key = (name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!key) return "#47f55a";
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return HUES[((hash ^ (hash >>> 13)) >>> 0) % HUES.length];
}

/** Sets `--hue` for the `tint`, `lit` and `text-hue` classes below it. */
export function hue(name: string | null | undefined): CSSProperties {
  return { "--hue": hueFor(name) } as CSSProperties;
}

/** Neighbouring tiles that are not about a subject. */
export const paletteHue = (index: number) => ({ "--hue": HUES[index % HUES.length] }) as CSSProperties;

/** A meeting type's own colour. Types saved before this palette existed get the nearest thing to it: a steady colour from their title. */
export function typeHue(type: { color: string; title: string }): CSSProperties {
  return HUES.includes(type.color.toLowerCase()) ? ({ "--hue": type.color } as CSSProperties) : hue(type.title);
}
