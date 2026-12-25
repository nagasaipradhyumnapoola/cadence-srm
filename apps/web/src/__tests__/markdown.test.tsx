import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "@/components/markdown";

const html = (text: string) => renderToStaticMarkup(<Markdown text={text} />);

describe("assistant answers", () => {
  it("never turns answer text into markup", () => {
    expect(html("<img src=x onerror=alert(1)>")).not.toContain("<img");
    expect(html("[click](javascript:alert(1))")).not.toContain("href");
    expect(html("[click](//evil.example)")).not.toContain("href");
  });
  it("shows lists, bold and links", () => {
    const out = html("Papers:\n- **May 2025**\n- [Unit 3](/study?subject=os&open=1)\n- [SRM](https://srmist.edu.in)\n\n1. one\n2. two");
    expect(out).toContain("<strong>May 2025</strong>");
    expect(out).toContain('href="/study?subject=os&amp;open=1"');
    expect(out).toMatch(/href="https:\/\/srmist\.edu\.in"[^>]*/);
    expect(out).toContain("<ol");
  });
  it("finishes on odd input", () => {
    for (const s of ["```\nopen code", "| a |", "- ", "#", "* not a list*", "\n\n"]) expect(typeof html(s)).toBe("string");
  });
});
