import net from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emailIsOn, sendBookingMail, type BookingMail } from "@/lib/email";

/** A mail server small enough to read: it accepts one password and keeps what it is given. */
function mailServer(password: string) {
  const got: Array<{ to: string; data: string }> = [];
  const server = net.createServer((socket) => {
    let to = "", data: string | null = null, rest = "";
    socket.write("220 test\r\n");
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      rest += chunk;
      for (let at; (at = rest.indexOf("\r\n")) >= 0; ) {
        const line = rest.slice(0, at);
        rest = rest.slice(at + 2);
        if (data !== null) {
          if (line === ".") {
            got.push({ to, data });
            data = null;
            socket.write("250 kept\r\n");
          } else data += line + "\n";
        } else if (/^EHLO/i.test(line)) socket.write("250-test\r\n250 AUTH PLAIN\r\n");
        else if (/^AUTH PLAIN/i.test(line)) socket.write(Buffer.from(line.slice(11), "base64").toString().endsWith(`\0${password}`) ? "235 ok\r\n" : "535 no\r\n");
        else if (/^RCPT TO/i.test(line)) {
          to = /<(.*)>/.exec(line)![1];
          socket.write("250 ok\r\n");
        } else if (/^DATA/i.test(line)) {
          data = "";
          socket.write("354 go\r\n");
        } else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
        else socket.write("250 ok\r\n");
      }
    });
  });
  return new Promise<{ got: typeof got; port: number; close: () => void }>((done) => server.listen(0, "127.0.0.1", () => done({ got, port: (server.address() as net.AddressInfo).port, close: () => server.close() })));
}

const mail: BookingMail = { to: "guest@example.test", plain: false, kind: "booked", title: "Doubts", hostName: "Asha", startsAt: "2027-01-05T04:30:00Z", endsAt: "2027-01-05T05:00:00Z", location: "Library", manageUrl: "https://example.test/m/abc" };

describe("sending booking emails", () => {
  let box: Awaited<ReturnType<typeof mailServer>>;
  beforeEach(async () => {
    box = await mailServer("abcdefghijklmnop");
    for (const name of ["RESEND_API_KEY", "EMAIL_FROM"]) vi.stubEnv(name, "");
    vi.stubEnv("SMTP_HOST", "127.0.0.1");
    vi.stubEnv("SMTP_PORT", String(box.port));
    vi.stubEnv("GMAIL_ADDRESS", "sender@example.test");
    vi.stubEnv("GMAIL_APP_PASSWORD", "abcd efgh ijkl mnop");
  });
  afterEach(() => {
    box.close();
    vi.unstubAllEnvs();
  });

  it("sends through Gmail with the password as Google shows it, spaces included", async () => {
    expect(await sendBookingMail(mail)).toBe(true);
    expect(box.got).toHaveLength(1);
    expect(box.got[0].to).toBe("guest@example.test");
    expect(box.got[0].data).toContain("From: Cadence <sender@example.test>");
    expect(box.got[0].data).toContain("Subject: Booked: Doubts with Asha");
    expect(box.got[0].data).toContain("https://example.test/m/abc");
  });

  it("treats the address as one address, never as a list", async () => {
    await sendBookingMail({ ...mail, to: "a@example.test, b@example.test" });
    expect(box.got.map((m) => m.to)).not.toContain("b@example.test");
  });

  it("reports a wrong password instead of breaking the booking, and keeps addresses out of the log", async () => {
    vi.stubEnv("GMAIL_APP_PASSWORD", "wrong");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendBookingMail(mail)).toBe(false);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/guest@|wrong/);
    log.mockRestore();
  });

  it("stays off when nothing is set", async () => {
    vi.stubEnv("GMAIL_APP_PASSWORD", "");
    expect(emailIsOn()).toBe(false);
    expect(await sendBookingMail(mail)).toBe(false);
  });
});
