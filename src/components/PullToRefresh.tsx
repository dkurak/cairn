"use client";
import { useEffect, useRef, useState } from "react";
import { pageScrollTop } from "@/lib/scroll";

const TRIGGER = 70; // px of (damped) pull that triggers a refresh
const MAX = 110;

/**
 * Pull down from the top to reload, with a spinner. Only in the home-screen app: Safari already has its own,
 * a home-screen web app has none. A reload picks up new data and any new version of the app.
 * Ignored inside the coach drawer, sheets and other scrolling panes.
 */
export default function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const start = useRef<number | null>(null);
  const pullRef = useRef(0);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!standalone) return;
    const skip = (t: EventTarget | null) => t instanceof Element && !!t.closest(".coach-drawer, .sheet, .sheet-wrap, .chat-log, .strip, input, textarea, select");
    const set = (v: number) => { pullRef.current = v; setPull(v); };

    const onStart = (e: TouchEvent) => {
      if (busy || pageScrollTop() > 0 || e.touches.length !== 1 || skip(e.target)) { start.current = null; return; }
      start.current = e.touches[0].clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (start.current == null) return;
      const dy = e.touches[0].clientY - start.current;
      if (dy <= 0 || pageScrollTop() > 0) { if (pullRef.current) set(0); return; }
      e.preventDefault(); // hold the page still while pulling
      set(Math.min(MAX, dy * 0.5));
    };
    const onEnd = () => {
      if (start.current == null) return;
      start.current = null;
      if (pullRef.current >= TRIGGER) {
        setBusy(true);
        set(TRIGGER);
        window.location.reload();
      } else set(0);
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [busy]);

  if (!pull && !busy) return null;
  const ready = pull >= TRIGGER;
  return (
    <div className="ptr" style={{ transform: `translate(-50%, ${pull - 44}px)` }} role="status" aria-live="polite" aria-label={busy ? "Refreshing" : ready ? "Release to refresh" : "Pull to refresh"}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" className={busy ? "spin" : ""} style={busy ? undefined : { transform: `rotate(${(pull / TRIGGER) * 270}deg)`, opacity: Math.min(1, pull / TRIGGER) }}>
        <path d="M12 3a9 9 0 1 0 9 9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        {!busy && <path d="M21 4v8h-8" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: ready ? 1 : 0.4 }} />}
      </svg>
    </div>
  );
}
