import { describe, expect, it } from "vitest";
import { addDays, openDays, type BookingContext, type BookingType } from "@/lib/booking";
import { bookingMailText } from "@/lib/email";
import { generateIcsEvent, googleCalendarUrl } from "@/lib/ics";

const NOW = Date.parse("2027-01-04T06:00:00+05:30");
const type: BookingType = { id: "t", slug: "s", title: "T", description: "", duration_minutes: 60, kind: "one_on_one", max_attendees: 1, location_value: "", color: "", min_notice_min: 0, booking_window_days: 5 };
const context = (over: Partial<BookingContext> = {}): BookingContext => ({
  profile: { id: "p", handle: "h", full_name: "H" },
  event_types: [type],
  academic_timetable_connected: true,
  classes_included: true,
  availability_rules: [],
  busy_intervals: [],
  ...over,
});
const starts = (c: BookingContext, t = type, from = "2027-01-05", n = 1) => openDays(c, t, from, n, NOW)[0].times.map((x) => x.starts_at);

describe("openDays", () => {
  it("offers nothing after the booking window", () => {
    const days = openDays(context(), type, "2027-01-08", 4, NOW);
    expect(days.map((d) => d.times.length > 0)).toEqual([true, true, false, false]);
  });

  it("closes a day off and uses only the special hours", () => {
    const c = context({
      date_overrides: [
        { date: "2027-01-05", kind: "off", start_time: null, end_time: null },
        { date: "2027-01-06", kind: "hours", start_time: "06:00:00", end_time: "07:00:00" },
      ],
    });
    expect(starts(c)).toEqual([]);
    expect(starts(c, type, "2027-01-06")).toEqual(["2027-01-06T00:30:00.000Z"]);
  });

  it("closes a day that reached its limit", () => {
    expect(starts(context({ full_dates: ["2027-01-05"] }))).toEqual([]);
  });

  it("keeps a group session open at its own start time while seats are left", () => {
    const at = "2027-01-05T04:30:00.000Z";
    const busy = [{ starts_at: at, ends_at: "2027-01-05T05:30:00.000Z", same_session: true }];
    const group = { ...type, kind: "group", max_attendees: 3 };
    const open = openDays(context({ busy_intervals: busy, seats: [{ starts_at: at, seats_left: 2 }] }), group, "2027-01-05", 1, NOW)[0].times;
    expect(open.find((t) => t.starts_at === at)?.seats_left).toBe(2);
    expect(open.some((t) => t.starts_at === "2027-01-05T05:00:00.000Z")).toBe(false);
    expect(starts(context({ busy_intervals: busy }), group)).not.toContain(at);
  });

  it("steps over month ends", () => {
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
  });
});

describe("booking messages", () => {
  const mail = { plain: false, to: "g@example.test", title: "Doubt\r\nBcc: x@example.test", hostName: "Asha", startsAt: "2027-01-05T04:30:00Z", endsAt: "2027-01-05T05:00:00Z", location: "Library", manageUrl: "https://example.test/m/abc" };

  it("keeps the subject on one line", () => {
    expect(bookingMailText({ ...mail, kind: "booked" }).subject).toBe("Booked: Doubt Bcc: x@example.test with Asha");
  });

  it("sends only our own words to an address nobody confirmed", () => {
    const { subject, text } = bookingMailText({ ...mail, plain: true, kind: "cancelled", title: "Win at evil.example", hostName: "Bank", location: "evil.example", reason: "evil.example" });
    expect(subject + text).not.toMatch(/evil|Bank/);
    expect(text).toContain("/m/abc");
  });

  it("gives the change link only while the meeting is on", () => {
    expect(bookingMailText({ ...mail, kind: "moved" }).text).toContain("https://example.test/m/abc");
    const gone = bookingMailText({ ...mail, kind: "cancelled", reason: "Fever" }).text;
    expect(gone).toContain("Reason: Fever");
    expect(gone).not.toContain("/m/abc");
  });

  it("writes calendar times the calendars understand", () => {
    expect(googleCalendarUrl(mail)).toContain("20270105T043000Z%2F20270105T050000Z");
    expect(generateIcsEvent({ uid: "1", title: "T", startsAt: mail.startsAt, endsAt: mail.endsAt })).toContain("TRIGGER:-PT15M");
  });
});
