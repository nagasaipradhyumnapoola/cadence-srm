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
  const icon = "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground";

  return (
    <div ref={boxRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={file.name} className="fixed inset-0 z-[80] flex flex-col bg-background pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] outline-none">
      <div className="flex items-center gap-1 border-b border-border py-1.5 pl-5 pr-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm leading-snug">{file.name}</p>
          {file.detail && <p className="truncate text-xs text-muted-foreground">{file.detail}</p>}
        </div>
        {onToggleSave && (
          <button type="button" onClick={onToggleSave} aria-pressed={saved} aria-label={saved ? "Remove from saved" : "Save for later"} className={icon}>
            <Bookmark className={`size-5 ${saved ? "fill-current text-primary" : ""}`} />
          </button>
        )}
        <a href={file.url} target="_blank" rel="noopener noreferrer" aria-label="Open the original" title="Open the original" className={icon}>
          <ExternalLink className="size-5" />
        </a>
        <button type="button" onClick={onClose} aria-label="Close" className={icon}>
          <X className="size-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {failed || !file.embed ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
            <p className="max-w-sm text-sm text-muted-foreground">
              {failed ? "This file did not open here. It may still open at its source." : "This one opens at its source."}
            </p>
            <Button asChild>
              <a href={file.url} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> Open the original
              </a>
            </Button>
          </div>
        ) : isPdf ? (
          <PdfReader url={file.embed} title={file.name} onFail={() => setFailed(true)} />
        ) : file.kind === "image" || file.kind === "album" ? (
          <div className="flex h-full flex-col gap-3 overflow-auto bg-muted p-2">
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
