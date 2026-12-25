"use client";

import { useEffect, useRef } from "react";

/** Escape to close, Tab kept inside, page scroll locked, and focus returned afterwards. */
export function useDialog(open: boolean, onClose: () => void) {
  const boxRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const returnTo = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    if (!boxRef.current?.contains(document.activeElement)) boxRef.current?.focus();

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closeRef.current();
      if (e.key !== "Tab" || !boxRef.current) return;
      const stops = [
        ...boxRef.current.querySelectorAll<HTMLElement>("a[href],button:not(:disabled),input,select,textarea,iframe,[tabindex='0']"),
      ].filter((el) => el.offsetParent !== null);
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === boxRef.current)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      returnTo?.focus?.();
    };
  }, [open]);

  return boxRef;
}
