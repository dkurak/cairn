"use client";
// Where you go and what you tap: a quiet tracker (mounted once in Shell) and the "How you use Cairn" card on Profile.
import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useApp } from "./AppProvider";
import { SectionCard } from "./ui";
import { MixBars } from "./charts/Charts";
import { pageName, pageOf, spent, summarizeUsage, tidyLabel, type UsageEvent } from "@/lib/usage";
import { shortDate } from "@/lib/format";

type Row = Omit<UsageEvent, "at"> & { at: string; user_id: string };
const QKEY = "cairn.usageQ";
const CLICKABLE = "a,button,summary,[role=button],[role=tab],[data-track]";

/** Which card (or part of the frame) a tap happened in. */
function tileOf(el: Element): string | null {
  if (el.closest(".coach-drawer")) return "Coach";
  const dlg = el.closest("[role=dialog]");
  if (dlg) return tidyLabel(dlg.getAttribute("aria-label") || dlg.querySelector("h2")?.textContent) ?? "Sheet";
  const card = el.closest(".card");
  if (card) return tidyLabel(card.querySelector("h2, h3, .stat-label")?.textContent) ?? "Card";
  if (el.closest(".nav, .navdrawer")) return "Menu";
  if (el.closest(".topbar")) return "Top bar";
  if (el.closest(".seg")) return "Range";
  return null;
}

function labelOf(el: Element): string | null {
  const h = el as HTMLElement;
  return tidyLabel(h.dataset?.track || el.getAttribute("aria-label") || h.innerText || el.textContent || el.getAttribute("title"));
}

/** Logs a view (with time on screen) per page and a tap per button/link. Batched, saved every 20s and when the app is hidden. */
export function useUsageTracking(sb: SupabaseClient, uid: string, path: string) {
  // the queue and the page being timed live outside React so listeners always see the latest
  useEffect(() => {
    let queue: Row[] = [];
    try { queue = JSON.parse(localStorage.getItem(QKEY) || "[]"); } catch { queue = []; }
    let off = false; // table missing (migration 0020 not applied): stop quietly
    let busy = false;
    const save = () => { try { localStorage.setItem(QKEY, JSON.stringify(queue.slice(-500))); } catch { /* ignore */ } };
    const flush = async () => {
      if (off || busy || !queue.length) return;
      busy = true;
      const batch = queue.slice(0, 200);
      const { error } = await sb.from("usage_events").insert(batch);
      busy = false;
      if (error && /usage_events|relation|schema cache/i.test(error.message)) { off = true; queue = []; save(); return; }
      if (!error) { queue = queue.slice(batch.length); save(); }
    };
    const push = (r: Omit<Row, "user_id" | "at">) => { if (off) return; queue.push({ ...r, user_id: uid, at: new Date().toISOString() }); save(); };
    (window as unknown as { __cairnUsage?: typeof push }).__cairnUsage = push;

    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.(CLICKABLE);
      if (!el) return;
      const target = labelOf(el);
      if (!target) return;
      push({ kind: "tap", path: pageOf(location.pathname), tile: tileOf(el), target, ms: null });
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") { endView(); void flush(); } else startView(location.pathname);
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("visibilitychange", onHide);
    const timer = setInterval(() => void flush(), 20000);
    void flush();
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("visibilitychange", onHide);
      clearInterval(timer);
      endView();
      void flush();
    };
  }, [sb, uid]);

  // a new page: close the old one's view (with time on screen) and start timing this one
  useEffect(() => {
    startView(path);
  }, [path]);
}

let current: { path: string; since: number } | null = null;
function endView() {
  if (!current) return;
  const ms = Date.now() - current.since;
  const push = (window as unknown as { __cairnUsage?: (r: Omit<Row, "user_id" | "at">) => void }).__cairnUsage;
  if (ms >= 800 && push) push({ kind: "view", path: current.path, tile: null, target: null, ms: Math.min(ms, 30 * 60 * 1000) });
  current = null;
}
function startView(path: string) {
  const p = pageOf(path);
  if (current?.path === p) return;
  endView();
  if (document.visibilityState !== "hidden") current = { path: p, since: Date.now() };
}

const RANGES = [{ key: 7, label: "Week" }, { key: 30, label: "Month" }, { key: 90, label: "Quarter" }] as const;
const MAIN = ["/", "/history", "/body", "/plan"];

/** Profile: which screens and cards get used, so the ones that don't can go. */
export function UsageCard() {
  const { sb, uid, today } = useApp();
  const [days, setDays] = useState<number>(30);
  const [events, setEvents] = useState<UsageEvent[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [page, setPage] = useState<string>("/");

  useEffect(() => {
    let live = true;
    const since = new Date(Date.now() - days * 86400000).toISOString();
    sb.from("usage_events").select("at, kind, path, tile, target, ms").eq("user_id", uid).gte("at", since).order("at", { ascending: false }).limit(10000)
      .then(({ data, error }) => {
        if (!live) return;
        if (error) { setMissing(true); setEvents([]); return; }
        setEvents((data ?? []) as UsageEvent[]);
      });
    return () => { live = false; };
  }, [sb, uid, days, today]);

  const sum = useMemo(() => summarizeUsage(events ?? [], (iso) => new Date(iso).toLocaleDateString("en-CA")), [events]);
  const byPage = new Map(sum.pages.map((p) => [p.page, p]));
  const first = events?.length ? events[events.length - 1].at : null;
  const pageTiles = sum.tiles.filter((t) => t.page === page);
  const pageTaps = sum.taps.filter((t) => t.page === page).slice(0, 12);
  const pages = Array.from(new Set([...MAIN, ...sum.pages.map((p) => p.page)]));

  return (
    <SectionCard title="How you use Cairn" aside={first ? `since ${shortDate(first.slice(0, 10))}` : undefined}>
      <span className="note">Which screens you open, how long you stay and what you tap, so the ones you don&apos;t use can go. Only you can see it.</span>
      <div className="seg self-start" role="group" aria-label="Time range">
        {RANGES.map((r) => <button key={r.key} aria-pressed={days === r.key} onClick={() => setDays(r.key)}>{r.label}</button>)}
      </div>
      {missing ? <p className="empty">This needs a database update (migration 0020) first.</p>
        : events == null ? <p className="empty">Loading...</p>
        : !events.length ? <p className="empty">Nothing yet. It starts counting now - check back in a few days.</p>
        : <>
          <table className="tbl">
            <thead><tr><th>Screen</th><th>Visits</th><th>Time</th><th>Days</th><th>Last</th></tr></thead>
            <tbody>
              {pages.map((p) => {
                const u = byPage.get(p);
                return (
                  <tr key={p}>
                    <td><button className="linkbtn" aria-pressed={page === p} onClick={() => setPage(p)}>{pageName(p)}</button></td>
                    <td>{u?.visits ?? 0}</td>
                    <td>{u ? spent(u.ms) : "-"}</td>
                    <td>{u?.days ?? 0}</td>
                    <td>{u?.last ? shortDate(new Date(u.last).toLocaleDateString("en-CA")) : "never"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {byPage.get(page) ? <>
          <strong>{pageName(page)}: taps by card</strong>
          {pageTiles.length ? <MixBars rows={pageTiles.map((t) => ({ label: t.tile, count: t.count }))} /> : <p className="empty">No taps on {pageName(page)} in this range.</p>}
          {pageTaps.length > 0 && <>
            <strong>Most tapped on {pageName(page)}</strong>
            <ul className="list">
              {pageTaps.map((t) => <li key={`${t.tile}|${t.target}`}><span>{t.target}{t.tile ? <span className="meta"> · {t.tile}</span> : null}</span><strong>{t.count}</strong></li>)}
            </ul>
          </>}
          </> : <p className="empty">You haven&apos;t opened {pageName(page)} in this range.</p>}
        </>}
    </SectionCard>
  );
}
