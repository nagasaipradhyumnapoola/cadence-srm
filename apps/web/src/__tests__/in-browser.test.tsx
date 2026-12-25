import React from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InBrowser } from "@/components/in-browser";

describe("InBrowser", () => {
  it("keeps its content out of the built page", () => {
    const html = renderToString(<InBrowser><h1>Friday, 25 December</h1></InBrowser>);
    expect(html).not.toContain("25 December");
    expect(html).toContain("aria-busy");
  });
});
