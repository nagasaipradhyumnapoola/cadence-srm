import { googleCalendarUrl } from "@/lib/ics";

/** Email is optional: without a sender set up, bookings still work and the guest keeps their link. */
export const emailIsOn = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export interface BookingMail {
  to: string;
  /** The address was typed by someone and never confirmed, so only our own fixed words may go to it. */
  plain: boolean;
  kind: "booked" | "requested" | "confirmed" | "declined" | "cancelled" | "moved";
  title: string;
  hostName: string;
  startsAt: string;
  endsAt: string;
  location?: string | null;
  reason?: string | null;
  manageUrl?: string | null;
}

const LEAD: Record<BookingMail["kind"], [subject: string, line: string]> = {
  booked: ["Booked", "You are booked."],
  requested: ["Request sent", "Your request was sent. You will hear back when it is accepted."],
  confirmed: ["Confirmed", "Your meeting is confirmed."],
  declined: ["Declined", "Your meeting request was declined."],
  cancelled: ["Cancelled", "This meeting was cancelled."],
  moved: ["New time", "This meeting has a new time."],
};

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

export function bookingMailText(mail: BookingMail): { subject: string; text: string } {
  const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(mail.startsAt));
  const on = mail.kind !== "declined" && mail.kind !== "cancelled";
  const [subject, line] = LEAD[mail.kind];
  if (mail.plain) {
    return {
      subject: `${subject}: your meeting on ${when}`,
      text: [line, "", `${when}, India time`, mail.manageUrl ? `\nSee the details: ${mail.manageUrl}` : null, "\nSomeone gave this address when booking on Cadence. If it was not you, ignore this email."].filter((x) => x !== null).join("\n"),
    };
  }
  const title = oneLine(mail.title);
  const host = oneLine(mail.hostName);
  return {
    subject: `${subject}: ${title} with ${host}`,
    text: [
      line,
      "",
      `${title} with ${host}`,
      `${when}, India time`,
      mail.location ? oneLine(mail.location) : null,
      mail.reason ? `\nReason: ${oneLine(mail.reason)}` : null,
      on && mail.kind !== "requested" ? `\nAdd to Google Calendar: ${googleCalendarUrl({ title: `${title} with ${host}`, location: mail.location ?? "", startsAt: mail.startsAt, endsAt: mail.endsAt })}` : null,
      on && mail.manageUrl ? `\nMove or cancel: ${mail.manageUrl}` : null,
    ]
      .filter((x) => x !== null)
      .join("\n"),
  };
}

/** Returns whether it was sent. A failed email never undoes a booking. */
export async function sendBookingMail(mail: BookingMail): Promise<boolean> {
  if (!emailIsOn() || !mail.to) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [mail.to], ...bookingMailText(mail) }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("booking email", res.status);
    return res.ok;
  } catch (err) {
    console.error("booking email", err);
    return false;
  }
}
