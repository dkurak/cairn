"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import Chat from "./Chat";

// Right-hand pane: stays mounted (so the chat keeps its state) and slides in over any page.
export default function CoachDrawer() {
  const { coachOpen, setCoachOpen } = useApp();
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape" && coachOpen) setCoachOpen(false); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [coachOpen, setCoachOpen]);

  // drag the left edge to widen the pane (laptop); the width is remembered. Double-click the edge for wide / normal.
  const MIN = 340, DEF = 440;
  const [w, setW] = useState(DEF);
  const drag = useRef(false);
  const max = () => Math.min(900, Math.round(window.innerWidth * 0.7));
  const apply = (n: number) => { const v = Math.max(MIN, Math.min(max(), Math.round(n))); setW(v); document.documentElement.style.setProperty("--coach-w", `${v}px`); try { localStorage.setItem("cairn.coachW", String(v)); } catch { /* ignore */ } };
  useEffect(() => {
    try { const v = Number(localStorage.getItem("cairn.coachW")); if (v >= MIN) { setW(Math.min(v, max())); document.documentElement.style.setProperty("--coach-w", `${Math.min(v, max())}px`); } } catch { /* ignore */ }
  }, []);

  return (
    <aside className={`coach-drawer${coachOpen ? " open" : ""}`} aria-label="Cairn coach" aria-hidden={!coachOpen} inert={!coachOpen}>
      <div className="drawer-grip" role="separator" aria-orientation="vertical" aria-label="Resize the coach pane" aria-valuenow={w} aria-valuemin={MIN} tabIndex={0}
        onPointerDown={(e) => { drag.current = true; document.documentElement.classList.add("coach-dragging"); (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (drag.current) apply(window.innerWidth - e.clientX); }}
        onPointerUp={() => { drag.current = false; document.documentElement.classList.remove("coach-dragging"); }}
        onDoubleClick={() => apply(w > DEF + 40 ? DEF : 720)}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); apply(w + 30); } else if (e.key === "ArrowRight") { e.preventDefault(); apply(w - 30); } }} />
      <div className="drawer-head">
        <h2>Cairn coach</h2>
        <span className="row nowrap gap-6"><Link href="/coach" className="link" onClick={() => setCoachOpen(false)}>Topics</Link><button className="link" onClick={() => setCoachOpen(false)} aria-label="Close coach">Close</button></span>
      </div>
      <Chat />
    </aside>
  );
}
