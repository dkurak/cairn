// Usage tracking: which pages get opened, for how long, and which buttons get tapped. Pure helpers here; the
// browser side (listeners, queue) is in components/Usage.tsx. Own rows only (migration 0020).

export type UsageEvent = { at: string; kind: "view" | "tap"; path: string; tile: string | null; target: string | null; ms: number | null };

/** One name per screen: /day/2026-12-19 -> /day, /library/<id> -> /library/[id], program pages -> /plan/program. */
export function pageOf(path: string): string {
  const p = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (p.startsWith("/day/")) return "/day";
  if (p.startsWith("/plan/program/")) return "/plan/program";
  if (p.startsWith("/history/review/")) return "/history/review";
  if (/^\/library\/[^/]+$/.test(p)) return "/library/[id]";
  return p;
}

const NAMES: Record<string, string> = {
  "/": "Today", "/day": "Day pages", "/body": "Body", "/plan": "Plan", "/plan/program": "Program pages",
  "/history": "History", "/history/review": "Year in review", "/library": "Library", "/library/[id]": "Workout pages", "/coach": "Coach topics", "/account": "Profile", "/people": "People",
};
export const pageName = (p: string) => NAMES[p] ?? p;

/** Tidy a button's text into a stable label: numbers, dates and long text collapse so the same control counts once. */
export function tidyLabel(s: string | null | undefined): string | null {
  if (!s) return null;
  let t = s.replace(/\s+/g, " ").trim();
  if (!t) return null;
  t = t.replace(/\b\d{4}-\d{2}-\d{2}\b/g, "<date>")
    .replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,? (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}\b/g, "<date>")
    .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}\b/g, "<date>")
    .replace(/\d+([.,]\d+)?/g, "#");
  return t.length > 48 ? t.slice(0, 47) + "…" : t;
}

export type PageUse = { page: string; name: string; visits: number; ms: number; days: number; last: string };
export type TapUse = { page: string; tile: string | null; target: string; count: number };

/** Roll events up per screen (visits, time, days used, last seen) and per control (taps). */
export function summarizeUsage(events: UsageEvent[], dayOf: (iso: string) => string = (s) => s.slice(0, 10)) {
  const pages = new Map<string, PageUse & { daySet: Set<string> }>();
  const taps = new Map<string, TapUse>();
  const page = (p: string) => {
    let u = pages.get(p);
    if (!u) pages.set(p, (u = { page: p, name: pageName(p), visits: 0, ms: 0, days: 0, last: "", daySet: new Set() }));
    return u;
  };
  for (const e of events) {
    const u = page(e.path);
    if (e.kind === "view") { u.visits++; u.ms += Math.max(0, e.ms ?? 0); }
    u.daySet.add(dayOf(e.at));
    if (e.at > u.last) u.last = e.at;
    if (e.kind === "tap" && e.target) {
      const k = `${e.path}|${e.tile ?? ""}|${e.target}`;
      const t = taps.get(k) ?? { page: e.path, tile: e.tile, target: e.target, count: 0 };
      t.count++;
      taps.set(k, t);
    }
  }
  const pageRows = [...pages.values()].map(({ daySet, ...u }) => ({ ...u, days: daySet.size }))
    .sort((a, b) => b.visits - a.visits || b.ms - a.ms);
  const tapRows = [...taps.values()].sort((a, b) => b.count - a.count || a.target.localeCompare(b.target));
  // taps per tile on each page: which cards get used at all
  const tiles = new Map<string, { page: string; tile: string; count: number }>();
  for (const t of tapRows) {
    if (!t.tile) continue;
    const k = `${t.page}|${t.tile}`;
    const r = tiles.get(k) ?? { page: t.page, tile: t.tile, count: 0 };
    r.count += t.count;
    tiles.set(k, r);
  }
  return { pages: pageRows, taps: tapRows, tiles: [...tiles.values()].sort((a, b) => b.count - a.count) };
}

/** "3h 10m", "12m", "40s". */
export function spent(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ""}`.trim();
}
