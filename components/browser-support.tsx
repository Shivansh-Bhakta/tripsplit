"use client";
import { useEffect } from "react";
export function BrowserSupport() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const sheets = document.querySelectorAll<HTMLElement>(".overlay .sheet");
      const sheet = sheets[sheets.length - 1];
      if (!sheet) return;
      const focusable = Array.from(
        sheet.querySelectorAll<HTMLElement>(
          "button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary",
        ),
      ).filter((el) => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0],
        last = focusable[focusable.length - 1];
      if (
        !sheet.contains(document.activeElement) ||
        (e.shiftKey
          ? document.activeElement === first
          : document.activeElement === last)
      ) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
