import type { SupabaseClient } from "@supabase/supabase-js";

/** What the phone and Windows apps understand. They answer every message with whether they may show notices. */
type Message = { type: "key"; key: string } | { type: "clear" } | { type: "check" } | { type: "status" } | { type: "settings" };
type Answer = { allowed: boolean };

interface AndroidPort {
  postMessage(message: string): void;
  onmessage: ((event: { data: string }) => void) | null;
}

declare global {
  interface Window {
    cadenceDevice?: AndroidPort;
    cadenceWindows?: boolean;
    __TAURI_INTERNALS__?: { invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> };
  }
}

const SAVED = "cadence-device";

/** Which app this page runs in. Null in a browser, and in app versions that cannot show notices. */
export function devicePlatform(): "android" | "windows" | null {
  if (typeof window === "undefined") return null;
  if (window.cadenceDevice) return "android";
  return window.cadenceWindows && window.__TAURI_INTERNALS__ ? "windows" : null;
}

let waiting: Array<(answer: Answer | null) => void> = [];

export function askDevice(message: Message): Promise<Answer | null> {
  const text = JSON.stringify(message);
  const port = window.cadenceDevice;
  if (!port) return devicePlatform() ? window.__TAURI_INTERNALS__!.invoke<Answer>("device_message", { message: text }).catch(() => null) : Promise.resolve(null);
  port.onmessage = (event) => waiting.shift()?.(JSON.parse(event.data) as Answer);
  return new Promise((done) => {
    const once = (answer: Answer | null) => {
      waiting = waiting.filter((w) => w !== once);
      done(answer);
    };
    waiting.push(once);
    port.postMessage(text);
    setTimeout(() => once(null), 4000);
  });
}

function saved(): { key: string; user: string } | null {
  try {
    return JSON.parse(localStorage.getItem(SAVED) ?? "null");
  } catch {
    return null;
  }
}

/** Gives this app its own key for this account. Runs on every start, so an app the server forgot comes back. */
export async function linkDevice(supabase: SupabaseClient, user: string): Promise<boolean> {
  const platform = devicePlatform();
  if (!platform) return false;
  let mine = saved();
  if (!mine || mine.user !== user) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    mine = { user, key: Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("") };
  }
  const { data, error } = await supabase.rpc("add_notice_device", { p_key: mine.key, p_platform: platform });
  if (error || !data) return false;
  localStorage.setItem(SAVED, JSON.stringify(mine));
  return Boolean(await askDevice({ type: "key", key: mine.key }));
}

/** After signing out, nothing more arrives on this device. */
export async function unlinkDevice(supabase: SupabaseClient): Promise<void> {
  const mine = saved();
  if (!mine) return;
  localStorage.removeItem(SAVED);
  if (devicePlatform()) await askDevice({ type: "clear" });
  await supabase.rpc("remove_notice_device", { p_key: mine.key });
}
