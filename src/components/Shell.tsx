"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import { setTravel } from "@/lib/actions";
import { optTravel } from "@/lib/optimistic";
import PullToRefresh from "./PullToRefresh";

const ICONS: Record<string, React.ReactNode> = {
  today: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></svg>,
  coach: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" /></svg>,
  body: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>,
  plan: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></svg>,
  history: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>,
  library: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h5v16H5zM10 4h5v16h-5zM16 6l4 1-3 13-4-1z" /></svg>,
};
const TABS = [
  { href: "/", key: "today", label: "Today" },
  { href: "#coach", key: "coach", label: "Coach" },
  { href: "/body", key: "body", label: "Body" },
  { href: "/plan", key: "plan", label: "Plan" },
  { href: "/history", key: "history", label: "History" },
  { href: "/library", key: "library", label: "Library" },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { data, sb, run, openTravel, status, coachOpen, setCoachOpen } = useApp();
  const { state, profile } = data;
  const [menu, setMenu] = useState(false);
  // hover the three lines to peek at the menu (overlays the page); click to pin it open (pushes the page)
  const [peek, setPeek] = useState(false);
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverOn = () => { if (!window.matchMedia("(hover: hover) and (min-width: 900px)").matches) return; if (peekTimer.current) clearTimeout(peekTimer.current); setPeek(true); };
  const hoverOff = () => { if (peekTimer.current) clearTimeout(peekTimer.current); peekTimer.current = setTimeout(() => setPeek(false), 300); };
  // a new page opens at its top (the browser kept the old scroll position). Moving between the weeks of one program keeps your place.
  const lastPage = useRef<string | null>(null);
  useEffect(() => {
    const page = path.replace(/\/week\/\d+$/, "");
    if (lastPage.current !== null && lastPage.current !== page && !window.location.hash) window.scrollTo(0, 0);
    lastPage.current = page;
  }, [path]);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const initial = (profile.display_name || "?").trim().charAt(0).toUpperCase();

  // the menu pushes the page (like the coach pane) and stays open while you navigate; remember the choice
  useEffect(() => { try { setMenu(localStorage.getItem("cairn.menu") === "1"); } catch { /* ignore */ } }, []);
  const toggleMenu = (open: boolean) => { setMenu(open); try { localStorage.setItem("cairn.menu", open ? "1" : "0"); } catch { /* ignore */ } };
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape" && !coachOpen) toggleMenu(false); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coachOpen]);

  const coachBtn = (cls: string) => (
    <button key="coach" className={cls} aria-expanded={coachOpen} onClick={() => setCoachOpen(!coachOpen)}>
      {ICONS.coach}<span>Coach</span>
    </button>
  );

  return (
    <div className={`shell-body${coachOpen ? " coach-open" : ""}${menu ? " menu-open" : ""}`}>
      <PullToRefresh />
      <header className="topbar">
        <div className="brandrow">
          <button className="hamburger" aria-label={menu ? "Close menu" : "Open menu"} aria-expanded={menu} onMouseEnter={hoverOn} onMouseLeave={hoverOff} onClick={() => { setPeek(false); toggleMenu(!menu); }}>
            <svg viewBox="0 0 64 64" aria-hidden="true" className="logomark"><rect width="64" height="64" rx="14" fill="#1d6a86" /><ellipse cx="31" cy="50.2" rx="21" ry="8.5" fill="#14566e" /><ellipse cx="31" cy="49" rx="21" ry="8.5" fill="#cfe3ea" /><ellipse cx="33" cy="37.7" rx="16" ry="7" fill="#14566e" /><ellipse cx="33" cy="36.5" rx="16" ry="7" fill="#e8f2f5" /><ellipse cx="31" cy="26.2" rx="11.5" ry="5.8" fill="#14566e" /><ellipse cx="31" cy="25" rx="11.5" ry="5.8" fill="#fff" /><ellipse cx="32.5" cy="16.7" rx="6.5" ry="4.4" fill="#14566e" /><ellipse cx="32.5" cy="15.5" rx="6.5" ry="4.4" fill="#f7b955" /></svg>
          </button>
          <span className="brand">Cairn</span>
        </div>
        <div className="right">
          <div className="seg" role="group" aria-label="Where are you training?">
            <button aria-pressed={!state.travel} onClick={() => state.travel && run(() => setTravel(sb, state, false), undefined, optTravel(false))}>At home</button>
            <button aria-pressed={state.travel} onClick={() => !state.travel && openTravel()}>Traveling</button>
          </div>
          <Link href="/account" className="avatar" aria-label="Account" title={profile.display_name}>{initial}</Link>
        </div>
      </header>
      <div className="content">
        {status && <div className="status topstatus" role="status">{status}</div>}
        {children}
      </div>

      {/* phone: bottom tabs */}
      <nav className="nav six" aria-label="Main">
        {TABS.map((t) => t.key === "coach" ? coachBtn("navbtn") : (
          <Link key={t.key} href={t.href} aria-current={active(t.href) ? "page" : undefined}>
            {ICONS[t.key]}<span>{t.label}</span>
          </Link>
        ))}
      </nav>

      {/* laptop: slide-out menu */}
      <aside className={`navdrawer${menu || peek ? " open" : ""}${peek && !menu ? " peek" : ""}`} aria-label="Menu" aria-hidden={!menu && !peek} inert={!menu && !peek} onMouseEnter={hoverOn} onMouseLeave={hoverOff} onClick={() => setPeek(false)}>
        <nav className="dnav" aria-label="Main menu">
          {TABS.map((t) => t.key === "coach" ? coachBtn("dnavbtn") : (
            <Link key={t.key} href={t.href} aria-current={active(t.href) ? "page" : undefined}>
              {ICONS[t.key]}<span>{t.label}</span>
            </Link>
          ))}
        </nav>
      </aside>
    </div>
  );
}
