import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** The template is committed, so everything secret in it has to stay empty or an obvious placeholder. */
const lines = readFileSync(fileURLToPath(new URL("../../../../.env.example", import.meta.url)), "utf8").split(/\r?\n/);
const SECRET = /(KEY|SECRET|PASSWORD|TOKEN|GMAIL_ADDRESS|OWNER_EMAIL)$/;

describe(".env.example", () => {
  it("holds no real secrets", () => {
    const filled = lines
      .map((line) => /^([A-Z0-9_]+)=(.+)$/.exec(line.trim()))
      .filter((m): m is RegExpExecArray => m !== null && SECRET.test(m[1]!) && !/PUBLI(C|SHABLE)/.test(m[1]!) && !/^(your_|replace_with_)/.test(m[2]!))
      // Only the name, so a failing run does not print the secret.
      .map((m) => m[1]);
    expect(filled).toEqual([]);
  });
});
