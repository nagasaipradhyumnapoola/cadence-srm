import { parsePortalGrids, type PortalGrid } from "@cadence/shared";

/** Browser only: turns something a student copied or saved into text grids. Nothing is uploaded here. */

const MAX_INPUT = 8 * 1024 * 1024;

function cellText(cell: Element): string {
  // textContent glues "<br>" lines and nested cells together, so walk nodes and keep gaps.
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent ?? "");
    else if (node instanceof Element && !/^(script|style|noscript)$/i.test(node.tagName)) {
      const inline = /^(a|b|i|u|em|strong|span|font|small|sub|sup)$/i.test(node.tagName);
      if (!inline) parts.push(" ");
      node.childNodes.forEach(walk);
      if (!inline) parts.push(" ");
    }
  };
  cell.childNodes.forEach(walk);
  return parts.join("").replace(/[\s\u00a0]+/g, " ").trim();
}

function tableGrid(table: HTMLTableElement): PortalGrid {
  const grid: PortalGrid = [];
  // Cells with rowspan, still filling later rows.
  const carried = new Map<number, { left: number; value: string }>();
  for (const row of Array.from(table.rows)) {
    const values: string[] = [];
    let column = 0;
    const fillCarried = () => {
      let held = carried.get(column);
      while (held) {
        values[column] = held.value;
        if (--held.left === 0) carried.delete(column);
        held = carried.get(++column);
      }
    };
    fillCarried();
    for (const cell of Array.from(row.cells)) {
      const value = cellText(cell);
      const rowSpan = Math.min(Math.max(cell.rowSpan, 1), 100);
      for (let i = 0; i < Math.min(Math.max(cell.colSpan, 1), 64); i++) {
        values[column] = value;
        if (rowSpan > 1) carried.set(column, { left: rowSpan - 1, value });
        column++;
      }
      fillCarried();
    }
    if (values.length) grid.push(Array.from(values, (v) => v ?? ""));
  }
  return grid;
}

/** Academia wraps saved pages in a script string: pageSanitizer.sanitize('…'). */
function unwrapAcademia(html: string): string {
  const match = /pageSanitizer\.sanitize\('((?:[^'\\]|\\[\s\S])*)'\s*\)/.exec(html);
  if (!match) return html;
  const simple: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v" };
  return match[1].replace(/\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|([\s\S]))/g, (_all, x, u, c) =>
    x || u ? String.fromCharCode(parseInt(x || u, 16)) : (simple[c] ?? c)
  );
}

export function htmlToGrids(html: string): PortalGrid[] {
  // DOMParser documents never run scripts or load images.
  const parse = (source: string) => new DOMParser().parseFromString(source, "text/html");
  let doc = parse(unwrapAcademia(html));
  const embedded = doc.querySelector("div.zc-pb-embed-placeholder-content[zmlvalue]")?.getAttribute("zmlvalue");
  if (embedded && /<table/i.test(embedded)) doc = parse(embedded);
  return Array.from(doc.querySelectorAll("table"))
    .map((t) => tableGrid(t as HTMLTableElement))
    .filter((g) => g.length > 0);
}

/** Phones often copy tables as tab separated text only. Blank lines separate tables. */
export function textToGrids(text: string): PortalGrid[] {
  return text
    .split(/\r?\n\s*\r?\n/)
    .map((block) =>
      block
        .split(/\r?\n/)
        .filter((line) => line.includes("\t"))
        .map((line) => line.split("\t").map((c) => c.trim()))
    )
    .filter((g) => g.length > 0);
}

/** Returns the tables worth keeping. Formatted copies win over plain text because they keep cell boundaries. */
export function extractGrids(input: { html?: string; text?: string }): PortalGrid[] {
  if ((input.html?.length ?? 0) + (input.text?.length ?? 0) > MAX_INPUT) {
    throw new Error("That page is too large. Copy just the page with your tables.");
  }
  const useful = (grids: PortalGrid[]) => {
    const r = parsePortalGrids(grids, "");
    return r.sections.length > 0 || Object.keys(r.profile).length > 0;
  };
  const fromHtml = input.html ? htmlToGrids(input.html) : [];
  if (useful(fromHtml)) return fromHtml;
  const fromText = textToGrids(input.text ?? "");
  return useful(fromText) ? fromText : [];
}
