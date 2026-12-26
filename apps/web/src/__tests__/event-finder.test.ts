import { describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ unstable_cache: (run: unknown) => run }));
import { checkEvents, daysOnly, notOver, sameEvent, saysDate, withFresh } from "@/lib/event-finder";

const page = (title: string, snippet: string, url = "https://a.example/x") => ({ title, snippet, url, published: null, srm_official: false });
const today = "2026-12-27";
const row = { page: 1, title: "MICROHACK'27", organizer: "Easwari Engineering College", starts: "2027-02-25", ends: null, deadline: "2027-01-23", venue: "Easwari Engineering College, Chennai", fee: "free", category: "hackathon", summary: "A hackathon." };
const good = page("Hackathons", "MICROHACK'27 | Easwari Engineering College, Chennai | 25 February 2027 | free. Registration closes 23 January 2027");

describe("events read from the web", () => {
  it("keeps an event its page backs up", () => {
    const [e] = checkEvents({ events: [row] }, [good], today);
    expect(e).toMatchObject({ title: "MICROHACK'27", category: "hackathon", scope: "external", date_only: true, source_url: good.url });
    expect(e!.registration_deadline).toContain("2027-01-23");
  });
  it("drops wrong dates, past dates, unknown pages and far places", () => {
    const out = (r: object, p = good) => checkEvents([{ ...row, ...r }], [p], today);
    expect(out({ starts: "2027-02-26" })).toEqual([]);
    expect(out({ starts: "2026-02-25" })).toEqual([]);
    expect(out({ page: 9 })).toEqual([]);
    expect(out({ title: "Some Other Fest" })).toEqual([]);
    const far = page("HackIndia Chennai Overdrive 2027", "Muthayammal Engineering College, Rasipuram, Namakkal. 11 February 2027");
    expect(out({ title: far.title, starts: "2027-02-11", organizer: "HackIndia", venue: "Muthayammal Engineering College, Rasipuram" }, far)).toEqual([]);
    expect(checkEvents(null, [good], today)).toEqual([]);
    expect(checkEvents({ events: "x" }, [good], today)).toEqual([]);
  });
  it("cleans page titles and keeps the event's own page over a list", () => {
    const list = page("Hackathons in Chennai", "HACK2027 Saveetha School of Engineering, Chennai 18 February 2027", "https://list.example/");
    const own = page("HACK2027 | Devfolio", "Saveetha School of Engineering, Chennai. 18 Feb 2027", "https://hack2027.example/");
    const r = { ...row, venue: "Saveetha School of Engineering, Chennai", organizer: null, starts: "2027-02-18" };
    const out = checkEvents([{ ...r, title: "HACK2027: Deadline, Prize & Registration | Techsnap" }, { ...r, page: 2, title: own.title }], [list, own], today);
    expect(out.map((e) => [e.title, e.source_url])).toEqual([["HACK2027", own.url]]);
  });
  it("reads the ways people write dates", () => {
    for (const t of ["8 January 2027", "8th & 9th Jan", "Jan 8, 2027", "2027-01-08", "08/01/2027", "08.01.27"]) expect(saysDate(t, "2027-01-08"), t).toBe(true);
    for (const t of ["18 January", "28 Jan", "Jan 18", "8 February"]) expect(saysDate(t, "2027-01-08"), t).toBe(false);
  });
  it("adds found events, links a stored one to its own page, and hides finished ones", () => {
    const [e] = checkEvents([row], [good], today);
    const stored = { id: "1", title: "MicroHack 2027, National Hackathon", starts_at: "2027-02-25T04:00:00Z", source_url: "https://unstop.com/", registration_url: "https://unstop.com/" };
    expect(sameEvent(stored, e!)).toBe(true);
    expect(withFresh([stored], [e!])).toEqual([{ ...stored, source_url: good.url, registration_url: null, own_page: true }]);
    expect(withFresh([], [e!])[0]).toMatchObject({ id: e!.external_key });
    expect(daysOnly([e!])[0]!.starts_at).toBe("2027-02-25");
    expect(notOver([stored], Date.parse("2027-03-01"))).toEqual([]);
  });
});
