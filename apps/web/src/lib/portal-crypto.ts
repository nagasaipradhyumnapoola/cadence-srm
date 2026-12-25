import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const LOCAL_KEY_FILE = path.resolve(process.cwd(), "..", "..", ".portal_session.key");

function getEncryptionKey(): Buffer {
  const envKey = process.env.PORTAL_ENCRYPTION_KEY?.trim();
  if (envKey) {
    return crypto.createHash("sha256").update(envKey).digest();
  }
  // On cloud (Vercel) without env var, derive only from non-public server secret or throw honestly
  if (process.env.VERCEL) {
    const fallbackSecret = process.env.CRON_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!fallbackSecret) {
      throw new Error("PORTAL_ENCRYPTION_KEY is not configured in Vercel environment variables.");
    }
    return crypto.createHash("sha256").update(fallbackSecret).digest();
  }
  // On localhost, persist a random 32-byte key in gitignored .portal_session.key so Next.js + local watcher share it
  if (fs.existsSync(LOCAL_KEY_FILE)) {
    const hex = fs.readFileSync(LOCAL_KEY_FILE, "utf8").trim();
    if (/^[0-9a-f]{64}$/i.test(hex)) {
      return Buffer.from(hex, "hex");
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(LOCAL_KEY_FILE, generated.toString("hex"), { mode: 0o600 });
  return generated;
}

export function encryptSecretJson(payload: Record<string, unknown>): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    alg: "aes-256-gcm",
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: encrypted.toString("base64"),
  });
}

export function decryptSecretJson<T = Record<string, unknown>>(blob: string): T {
  const parsed = JSON.parse(blob) as { iv: string; tag: string; data: string };
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(parsed.iv, "base64"));
  decipher.setAuthTag(Buffer.from(parsed.tag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(parsed.data, "base64")),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString("utf8")) as T;
}

export function maskNetId(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  const at = s.indexOf("@");
  if (at > 0) {
    const local = s.slice(0, at);
    const domain = s.slice(at);
    return `${local.slice(0, Math.min(2, local.length))}***${domain}`;
  }
  return `${s.slice(0, Math.min(2, s.length))}***`;
}
