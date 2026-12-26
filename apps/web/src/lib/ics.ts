interface CalendarEvent {
  title: string;
  location?: string;
  startsAt: string;
  endsAt: string;
}

export function googleCalendarUrl(e: CalendarEvent): string {
  const at = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${at(e.startsAt)}/${at(e.endsAt)}`, location: e.location ?? "" })}`;
}

export function outlookCalendarUrl(e: CalendarEvent): string {
  return `https://outlook.live.com/calendar/0/deeplink/compose?${new URLSearchParams({ path: "/calendar/action/compose", rru: "addevent", subject: e.title, startdt: e.startsAt, enddt: e.endsAt, location: e.location ?? "" })}`;
}

export function generateIcsEvent(input: {
  uid: string;
  title: string;
  description?: string;
  location?: string;
  startsAt: string;
  endsAt: string;
}): string {
  const fmt = (iso: string) =>
    new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const esc = (s = "") =>
    s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Cadence SRM//Scheduling Platform//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${input.uid}@cadence-srm`,
    `DTSTAMP:${fmt(new Date().toISOString())}`,
    `DTSTART:${fmt(input.startsAt)}`,
    `DTEND:${fmt(input.endsAt)}`,
    `SUMMARY:${esc(input.title)}`,
    input.description ? `DESCRIPTION:${esc(input.description)}` : "",
    input.location ? `LOCATION:${esc(input.location)}` : "",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Reminder",
    "TRIGGER:-PT15M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .join("\r\n");
}
