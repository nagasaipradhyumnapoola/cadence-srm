"use client";

import React, { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Minus, Plus } from "lucide-react";

const ASSETS = "/pdfjs/";

/** Draws every page itself. Phone browsers show an embedded PDF as a blank box or its first page only. */
export function PdfReader({ url, title, onFail }: { url: string; title: string; onFail: () => void }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [ratio, setRatio] = useState(1.414);
  const [zoom, setZoom] = useState(1);
  const [page, setPage] = useState(1);
  const [boxWidth, setBoxWidth] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const failRef = useRef(onFail);
  failRef.current = onFail;

  useEffect(() => {
    let live = true;
    let stop: (() => void) | undefined;
    setDoc(null);
    (async () => {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = `${ASSETS}pdf.worker.min.mjs`;
      const task = pdfjs.getDocument({
        url,
        // Scanned papers often use image formats that need these decoders.
        wasmUrl: `${ASSETS}wasm/`,
        cMapUrl: `${ASSETS}cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${ASSETS}standard_fonts/`,
        disableAutoFetch: true,
      });
      stop = () => void task.destroy();
      if (!live) return stop();
      const loaded = await task.promise;
      const view = (await loaded.getPage(1)).getViewport({ scale: 1 });
      if (!live) return;
      setRatio(view.height / view.width);
      setDoc(loaded);
    })().catch((err) => {
      if (!live) return;
      console.error("PDF did not open", err);
      failRef.current();
    });
    return () => {
      live = false;
      stop?.();
    };
  }, [url]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(() => setBoxWidth(box.clientWidth));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const width = Math.max(200, Math.min(boxWidth - 16, 900)) * zoom;
  const step = width * ratio + 12;
  const button = "flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-[var(--text)] hover:bg-[var(--surface-muted)] disabled:cursor-default disabled:opacity-40";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        ref={boxRef}
        tabIndex={0}
        aria-label={title}
        onScroll={(e) => setPage(Math.min(doc?.numPages ?? 1, Math.floor((e.currentTarget.scrollTop + e.currentTarget.clientHeight / 2) / step) + 1))}
        className="min-h-0 flex-1 overflow-auto bg-[var(--surface-muted)] p-2"
      >
        {!doc && <p className="py-16 text-center text-sm text-[var(--text-muted)]">Opening file…</p>}
        {doc &&
          boxWidth > 0 &&
          Array.from({ length: doc.numPages }, (_, i) => <PdfPage key={i} doc={doc} number={i + 1} width={width} ratio={ratio} root={boxRef} />)}
      </div>
      {doc && (
        <div className="flex items-center justify-center gap-1 border-t border-[var(--border)] text-sm text-[var(--text)]">
          <button type="button" aria-label="Zoom out" className={button} disabled={zoom <= 0.6} onClick={() => setZoom((z) => Math.max(0.6, z / 1.25))}>
            <Minus className="h-4 w-4" />
          </button>
          <span className="min-w-28 text-center font-mono-tabular text-xs">
            Page {page} of {doc.numPages}
          </span>
          <button type="button" aria-label="Zoom in" className={button} disabled={zoom >= 3} onClick={() => setZoom((z) => Math.min(3, z * 1.25))}>
            <Plus className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

function PdfPage({ doc, number, width, ratio, root }: { doc: PDFDocumentProxy; number: number; width: number; ratio: number; root: React.RefObject<HTMLDivElement | null> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const holderRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder) return;
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { root: root.current, rootMargin: "1200px 0px" });
    observer.observe(holder);
    return () => observer.disconnect();
  }, [root]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!near) {
      // Drop far pages so a 300-page file does not fill a phone's memory.
      canvas.width = 0;
      canvas.height = 0;
      return;
    }
    let live = true;
    let cancel: (() => void) | undefined;
    void doc
      .getPage(number)
      .then((page) => {
        if (!live) return;
        const base = page.getViewport({ scale: 1 });
        const density = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: Math.min((width / base.width) * density, 3000 / base.width) });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const task = page.render({ canvas, viewport });
        cancel = () => task.cancel();
        return task.promise;
      })
      .catch(() => {});
    return () => {
      live = false;
      cancel?.();
    };
  }, [doc, number, near, width]);

  return (
    <div ref={holderRef} className="mx-auto mb-3 bg-white shadow-sm" style={{ width, height: width * ratio }}>
      <canvas ref={canvasRef} role="img" aria-label={`Page ${number}`} className="h-full w-full object-contain" />
    </div>
  );
}
