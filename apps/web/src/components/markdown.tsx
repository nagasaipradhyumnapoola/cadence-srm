import React from "react";
import Link from "next/link";

/** Shows the small part of Markdown that answers use. Everything is built as React text, so page content can never add markup. */
export function Markdown({ text }: { text: string }) {
  return <div className="space-y-2.5 break-words">{blocks(text)}</div>;
}

const BULLET = /^\s*[-*•]\s+/;
const NUMBER = /^\s*\d+[.)]\s+/;

function blocks(text: string): React.ReactNode[] {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
    } else if (line.trim().startsWith("```")) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith("```"); i++) code.push(lines[i]);
      i++;
      out.push(
        <pre key={i} className="overflow-x-auto rounded-xl bg-[var(--surface-muted)] p-3 text-xs">
          <code>{code.join("\n")}</code>
        </pre>
      );
    } else if (/^#{1,6}\s/.test(line)) {
      out.push(
        <p key={i} className="font-bold">
          {inline(line.replace(/^#+\s*/, ""))}
        </p>
      );
      i++;
    } else if (/^\s*\|.*\|\s*$/.test(line)) {
      const rows: string[][] = [];
      for (; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) {
        if (!/^[\s|:-]+$/.test(lines[i])) rows.push(lines[i].trim().slice(1, -1).split("|").map((c) => c.trim()));
      }
      out.push(
        <div key={`t${i}`} className="overflow-x-auto">
          <table className="text-left text-xs">
            <tbody>
              {rows.map((r, n) => (
                <tr key={n} className="border-b border-[var(--border)]">
                  {r.map((c, m) => (n === 0 ? <th key={m} className="py-1.5 pr-4 font-bold">{inline(c)}</th> : <td key={m} className="py-1.5 pr-4">{inline(c)}</td>))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    } else if (BULLET.test(line) || NUMBER.test(line)) {
      const marker = BULLET.test(line) ? BULLET : NUMBER;
      const items: string[] = [];
      for (; i < lines.length && marker.test(lines[i]); i++) items.push(lines[i].replace(marker, ""));
      const List = marker === BULLET ? "ul" : "ol";
      out.push(
        <List key={`l${i}`} className={`space-y-1 pl-5 ${marker === BULLET ? "list-disc" : "list-decimal"}`}>
          {items.map((item, n) => (
            <li key={n}>{inline(item)}</li>
          ))}
        </List>
      );
    } else {
      const para: string[] = [];
      for (; i < lines.length && lines[i].trim() && !BULLET.test(lines[i]) && !NUMBER.test(lines[i]) && !/^(#{1,6}\s|\s*```|\s*\|.*\|\s*$)/.test(lines[i]); i++) para.push(lines[i]);
      out.push(<p key={`p${i}`} className="whitespace-pre-line">{inline(para.join("\n"))}</p>);
    }
  }
  return out;
}

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|https?:\/\/[^\s)<>\]]+|(?<![*\w])\*[^*\s][^*]*\*(?![*\w]))/g;

function inline(text: string): React.ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith("**") && part.length > 4) return <strong key={i}>{inline(part.slice(2, -2))}</strong>;
    if (part.startsWith("`") && part.length > 2) return <code key={i} className="rounded bg-[var(--surface-muted)] px-1 py-0.5 text-[0.9em]">{part.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) return <SafeLink key={i} href={link[2]}>{link[1]}</SafeLink>;
    if (/^https?:\/\//.test(part)) {
      const url = part.replace(/[.,;:!?]+$/, "");
      return (
        <React.Fragment key={i}>
          <SafeLink href={url}>{url.replace(/^https?:\/\/(www\.)?/, "")}</SafeLink>
          {part.slice(url.length)}
        </React.Fragment>
      );
    }
    if (/^\*[^*]+\*$/.test(part)) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}

function SafeLink({ href, children }: { href: string; children: React.ReactNode }) {
  const style = "font-semibold text-[var(--primary-ink)] underline underline-offset-2";
  if (/^\/(?![/\\])/.test(href)) return <Link href={href} className={style}>{children}</Link>;
  if (/^https?:\/\//.test(href)) return <a href={href} target="_blank" rel="noopener noreferrer" className={style}>{children}</a>;
  return <>{children}</>;
}
