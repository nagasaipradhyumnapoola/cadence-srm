const OFFICIAL = ["srmist.edu.in", "www.srmist.edu.in", "academia.srmist.edu.in", "sp.srmist.edu.in"];

/** Models sometimes write their planning before the reply. Only the part in answer tags is for the student. */
export function finalAnswer(text: string): string {
  const withoutThinking = text.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, "");
  const tagged = /<answer>([\s\S]*?)(?:<\/answer>|$)/i.exec(withoutThinking)?.[1].trim();
  return tagged || withoutThinking.replace(/<\/?answer>/gi, "").trim();
}

/**
 * Keeps links the assistant was given and turns the rest into plain text.
 * Models invent addresses that look right, such as a results page that does not exist.
 */
export function keepKnownLinks(text: string, known: Iterable<string | null>): string {
  const clean = (url: string) => url.replace(/[#?].*$/, "").replace(/\/+$/, "").toLowerCase();
  const allowed = new Set([...known].filter((u): u is string => Boolean(u)).map(clean));
  const ok = (url: string) => {
    if (/^\/(?!\/)/.test(url)) return true;
    if (!URL.canParse(url)) return false;
    const u = new URL(url);
    return allowed.has(clean(url)) || (u.protocol === "https:" && OFFICIAL.includes(u.hostname) && u.pathname === "/");
  };
  return text
    // They also like to put a made-up site in front of a page of this one.
    .replace(/\]\(https?:\/\/[^/)\s]+(\/study\?subject=[^)\s]+)/g, "]($1")
    // Or to leave out the slash it starts with.
    .replace(/\]\((?:\.\/)?(study\?subject=[^)\s]+)/g, "](/$1")
    .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (whole, label: string, url: string) => (ok(url) ? whole : label))
    .replace(/(^|[\s(<])(https?:\/\/[^\s)>\]]+)/g, (whole, before: string, url: string) => {
      const bare = url.replace(/[.,;:!?*]+$/, "");
      return ok(bare) ? whole : `${before}${URL.canParse(bare) ? new URL(bare).hostname : ""}`;
    });
}
