import type { CSSProperties } from "react";

const HUES = ["#c3cfa3", "#e6bda3", "#a6c0d6", "#dba6ac", "#d9c899", "#b9b4d6", "#a3c9b8", "#d3aec6"];

/** One subject keeps one colour on every page, so a class, its exam and its attendance are easy to connect. */
export function hueFor(name: string | null | undefined): string {
  const key = (name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!key) return "#e9a98a";
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return HUES[((hash ^ (hash >>> 13)) >>> 0) % HUES.length];
}

/** Sets `--hue` for the `tint`, `lit` and `text-hue` classes below it. */
export function hue(name: string | null | undefined): CSSProperties {
  return { "--hue": hueFor(name) } as CSSProperties;
}
