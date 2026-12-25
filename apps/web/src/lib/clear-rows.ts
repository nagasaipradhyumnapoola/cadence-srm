export const PREFIX = "cadence-rows";

/** On sign out, leaves only rows that exist nowhere else. */
export function clearSyncedRows() {
  try {
    for (const key of Object.keys(localStorage).filter((k) => k.startsWith(`${PREFIX}:`))) {
      const waiting = (JSON.parse(localStorage.getItem(key) ?? "[]") as Array<{ _waiting?: true }>).filter((r) => r._waiting);
      if (waiting.length) localStorage.setItem(key, JSON.stringify(waiting));
      else localStorage.removeItem(key);
    }
  } catch {
    // Nothing to clear.
  }
}
