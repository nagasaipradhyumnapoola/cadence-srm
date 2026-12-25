"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Bookmark, ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui";
import { useDialog } from "@/lib/use-dialog";
import type { LibraryKind } from "@/lib/study-library-types";

const PdfReader = dynamic(() => import("./pdf-reader").then((m) => m.PdfReader), { ssr: false });

export interface ViewerFile {
  name: string;
  detail?: string;
  kind: LibraryKind;
  embed: string | null;
  pages?: string[];
  url: string;
}

/** Full-screen reader for PDFs, images, Office files and Drive links. */
export function DocViewer({ file, onClose, saved, onToggleSave }: { file: ViewerFile | null; onClose: () => void; saved?: boolean; onToggleSave?: () => void }) {
  const boxRef = useDialog(Boolean(file), onClose);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [file]);
  if (!file) return null;
  const isPdf = file.kind === "pdf" && file.embed;
  const icon = "flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]";

  return (
    <div ref={boxRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={file.name} className="fixed inset-0 z-[80] flex flex-col bg-[var(--surface)] pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] outline-none">
      <div className="flex items-center gap-1 border-b border-[var(--border)] py-1 pl-4 pr-1">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-[var(--text)]">{file.name}</p>
          {file.detail && <p className="truncate text-xs text-[var(--text-muted)]">{file.detail}</p>}
        </div>
        {onToggleSave && (
          <button type="button" onClick={onToggleSave} aria-pressed={saved} aria-label={saved ? "Remove from saved" : "Save for later"} className={icon}>
            <Bookmark className={`h-5 w-5 ${saved ? "fill-current text-[var(--primary)]" : ""}`} />
          </button>
        )}
        <a href={file.url} target="_blank" rel="noopener noreferrer" aria-label="Open the original" title="Open the original" className={icon}>
          <ExternalLink className="h-5 w-5" />
        </a>
        <button type="button" onClick={onClose} aria-label="Close" className={icon}>
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {failed || !file.embed ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
            <p className="max-w-sm text-sm text-[var(--text-muted)]">
              {failed ? "This file did not open here. It may still open at its source." : "This one opens at its source."}
            </p>
            <a href={file.url} target="_blank" rel="noopener noreferrer">
              <Button>
                <ExternalLink className="h-4 w-4" /> Open the original
              </Button>
            </a>
          </div>
        ) : isPdf ? (
          <PdfReader url={file.embed} title={file.name} onFail={() => setFailed(true)} />
        ) : file.kind === "image" || file.kind === "album" ? (
          <div className="h-full space-y-3 overflow-auto bg-[var(--surface-muted)] p-2">
            {(file.pages ?? [file.embed]).map((src, i, all) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={src} src={src} alt={all.length > 1 ? `${file.name}, picture ${i + 1} of ${all.length}` : file.name} loading={i > 1 ? "lazy" : undefined} onError={() => all.length === 1 && setFailed(true)} className="mx-auto min-h-24 max-w-full" />
            ))}
          </div>
        ) : (
          <iframe src={file.embed} title={file.name} className="h-full w-full border-0 bg-white" allow="fullscreen" referrerPolicy="no-referrer" />
        )}
      </div>
    </div>
  );
}
