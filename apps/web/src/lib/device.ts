import type { SupabaseClient } from "@supabase/supabase-js";

/** What the phone and Windows apps understand. They answer every message with whether they may show notices. */
type Message =
  | { type: "key"; key: string }
  | { type: "clear" | "check" | "status" | "settings" }
  | { type: "srm.status" | "srm.signin" | "srm.disconnect"; user: string }
  | { type: "srm.page"; user: string; page: string };
/** `srm` is missing in app versions that cannot sign in to SRM. */
export interface Answer {
  id?: number;
  allowed: boolean;
  srm?: { connected: boolean; html?: string; error?: "signed_out" | "offline" | "server" | "busy" | "unsupported" | "changed" | "closed" };
}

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

let waiting: Array<{ id: number; done: (answer: Answer | null) => void }> = [];
let lastId = 0;

/** Null when the app does not answer in time. Pass 0 to wait as long as the person needs. */
export function askDevice(message: Message, wait = 4000): Promise<Answer | null> {
  const id = ++lastId;
  const text = JSON.stringify({ ...message, id });
  const port = window.cadenceDevice;
  if (!port) return devicePlatform() ? window.__TAURI_INTERNALS__!.invoke<Answer>("device_message", { message: text }).catch(() => null) : Promise.resolve(null);
  port.onmessage = (event) => {
    const answer = JSON.parse(event.data) as Answer;
    // Older apps answer in order and without an id.
    (answer.id ? waiting.find((w) => w.id === answer.id) : waiting[0])?.done(answer);
  };
  return new Promise((resolve) => {
    const done = (answer: Answer | null) => {
      waiting = waiting.filter((w) => w.id !== id);
      resolve(answer);
    };
    waiting.push({ id, done });
    port.postMessage(text);
    if (wait) setTimeout(() => done(null), wait);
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
