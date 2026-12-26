import nodemailer from "nodemailer";
import { googleCalendarUrl } from "@/lib/ics";

/** An app password is shown by Google in groups of four. The spaces are not part of it. */
const gmail = () => ({ user: process.env.GMAIL_ADDRESS?.trim() ?? "", pass: process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "") ?? "" });
const gmailIsOn = () => Boolean(gmail().user && gmail().pass);
const resendIsOn = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

/** Email is optional: without a sender set up, bookings still work and the guest keeps their link. */
export const emailIsOn = () => gmailIsOn() || resendIsOn();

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

async function sendWithResend(to: string, message: { subject: string; text: string }) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], ...message }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}`);
}

async function sendWithGmail(to: string, message: { subject: string; text: string }) {
  const { user, pass } = gmail();
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT) || 465;
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    // The password never travels in the open, except to a test server on this computer.
    requireTLS: port !== 465 && host !== "127.0.0.1",
    auth: { user, pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 8000,
  });
  try {
    await transport.sendMail({ from: { name: "Cadence", address: user }, to: { name: "", address: to }, ...message });
  } finally {
    transport.close();
  }
}

/** Returns whether it was sent. A failed email never undoes a booking. */
export async function sendBookingMail(mail: BookingMail): Promise<boolean> {
  if (!emailIsOn() || !mail.to) return false;
  try {
    await (resendIsOn() ? sendWithResend : sendWithGmail)(mail.to, bookingMailText(mail));
    return true;
  } catch (err) {
    // The full error can repeat the guest's address, which has no place in the logs.
    console.error("booking email failed", (err as { code?: string }).code ?? (err as Error).name);
    return false;
  }
}
