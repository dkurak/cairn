// Year in review: the highlights of a period (a year for now; built so a quarter or month can use the same numbers later).
// Leans on the good stuff: how often you moved, your longest runs of consistency, best week and month, biggest days.
// Lowlights are kept to a few gentle facts (quietest month, longest break, flare-ups).
import type { AppData } from "./types";
import { addDays } from "./rules";
import { daysBetween, parseISO as parse } from "./format";
import { activityTotals, allSessions, groupInfo, orderGroups, weekStart, type Bucket, type GroupKey, type Sess, type Window } from "./stats";
import { areaFlares, FLARE_AT } from "./flares";

export type Period = { key: string; kind: "year"; label: string; start: string; end: string };

/** "2026" -> that calendar year. Anything else -> null. */
export function periodOf(key: string): Period | null {
  const m = /^(\d{4})$/.exec(key);
  if (!m) return null;
  const y = Number(m[1]);
  if (y < 2000 || y > 2100) return null;
  return { key, kind: "year", label: String(y), start: `${y}-01-01`, end: `${y}-12-31` };
}

/** Years that have at least one session, newest first. */
export function reviewYears(data: AppData, today: string): string[] {
  const ys = new Set(allSessions(data).filter((x) => x.date <= today).map((x) => x.date.slice(0, 4)));
  return [...ys].sort().reverse();
}

/** The year to feature: last year through February if it has sessions, otherwise this year. */
export function featuredYear(data: AppData, today: string): { year: string; finished: boolean } | null {
  const ys = reviewYears(data, today);
  if (!ys.length) return null;
  const thisY = today.slice(0, 4), lastY = String(Number(thisY) - 1);
  if (today.slice(5, 7) <= "02" && ys.includes(lastY)) return { year: lastY, finished: true };
  return ys[0] === thisY ? { year: thisY, finished: false } : { year: ys[0], finished: true };
}

export type Run = { length: number; start: string; end: string };
export type Review = {
  period: Period;
  from: string; to: string;           // what's covered: starts at the first tracked day, ends today for a year in progress
  finished: boolean;
  days: number;                       // days covered
  sess: Sess[];
  sessions: number;
  activeDays: number;
  weeks: number;                      // Monday weeks touching the covered days
  activeWeeks: number;                // weeks with at least one session
  minutes: number; timed: number;
  miles: number;
  groups: { key: GroupKey; label: string; color: string; count: number; pct: number }[];
  variety: number;
  dayStreak: Run | null;              // most days in a row with a session
  weekStreak: Run | null;             // most weeks in a row with a session (start = a Monday)
  steadyStretch: Run | null;          // most weeks in a row with 3+ active days
  bestWeek: { start: string; sessions: number; activeDays: number } | null;
  bestMonth: { start: string; sessions: number; activeDays: number } | null;
  quietMonth: { start: string; sessions: number } | null;   // fewest sessions among the full months covered
  longestBreak: Run | null;           // most days in a row with nothing logged, between two sessions
  busiestDay: { date: string; n: number; whats: string[] } | null;
  longestSession: { date: string; what: string; mins: number } | null;
  tours: { count: number; vert: number; biggest: { date: string; vert: number } | null; cleanMornings: number; withNextAm: number };
  resort: { days: number; downFt: number; biggestDownFt: number; topMph: number | null };
  favorites: { what: string; n: number }[];   // most-logged gym workouts
  pain: { painted: number; green: number; flares: number; flareDays: number; calmRun: Run | null; area: string | null };
  months: Bucket[];
  win: Window;                        // for the calendar grid
};

const monthKey = (d: string) => d.slice(0, 7) + "-01";

/** Longest run of consecutive items in a sorted list of unique ISO dates, where `step` says how far apart neighbours are. */
function longestRun(sorted: string[], step: number): Run | null {
  let best: Run | null = null, cur: Run | null = null;
  for (const d of sorted) {
    if (cur && daysBetween(cur.end, d) === step) { cur.end = d; cur.length++; }
    else cur = { length: 1, start: d, end: d };
    if (!best || cur.length > best.length) best = { ...cur };
  }
  return best;
}

export function periodReview(data: AppData, period: Period, today: string): Review | null {
  const everything = allSessions(data);
  const tracked = [...data.log.map((e) => e.date), ...data.checks.map((c) => c.date), ...data.checkins.map((c) => c.date), ...(data.activities ?? []).map((a) => a.date)]
    .filter((d) => d >= period.start && d <= period.end && d <= today).sort();
  if (!tracked.length) return null;
  const from = tracked[0];
  const to = period.end < today ? period.end : today;
  const finished = period.end < today;
  const sess = everything.filter((x) => x.date >= from && x.date <= to).sort((a, b) => (a.date < b.date ? -1 : 1));
  const days = daysBetween(from, to) + 1;

  const activeDates = [...new Set(sess.map((x) => x.date))].sort();
  const weekKeys = [...new Set(activeDates.map(weekStart))].sort();
  const firstWeek = weekStart(from);
  const weeks = Math.round(daysBetween(firstWeek, weekStart(to)) / 7) + 1;

  // consistency
  const dayStreak = longestRun(activeDates, 1);
  const weekStreak = longestRun(weekKeys, 7);
  const perWeek = new Map<string, Set<string>>();
  for (const d of activeDates) { const w = weekStart(d); perWeek.set(w, (perWeek.get(w) ?? new Set()).add(d)); }
  const steadyWeeks = [...perWeek.entries()].filter(([, s]) => s.size >= 3).map(([w]) => w).sort();
  const steadyStretch = longestRun(steadyWeeks, 7);
  let bestWeek: Review["bestWeek"] = null;
  for (const [w, s] of perWeek) {
    const n = sess.filter((x) => weekStart(x.date) === w).length;
    if (!bestWeek || s.size > bestWeek.activeDays || (s.size === bestWeek.activeDays && n > bestWeek.sessions)) bestWeek = { start: w, sessions: n, activeDays: s.size };
  }

  // months
  const months: Bucket[] = [];
  for (let d = monthKey(from); d <= to; ) {
    months.push({ start: d, label: d, counts: {}, total: 0, mins: 0, timed: 0, vert: 0, miles: 0 });
    const dt = parse(d); dt.setMonth(dt.getMonth() + 1, 1);
    d = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-01`;
  }
  for (const x of sess) { const b = months.find((m) => m.start === monthKey(x.date)); if (b) { b.counts[x.group] = (b.counts[x.group] ?? 0) + 1; b.total++; b.vert += x.vert; b.miles += x.miles; if (x.mins) { b.mins += x.mins; b.timed++; } } }
  const monthDays = (m: string) => new Set(activeDates.filter((d) => d.startsWith(m.slice(0, 7)))).size;
  let bestMonth: Review["bestMonth"] = null;
  for (const m of months) { const ad = monthDays(m.start); if (m.total && (!bestMonth || ad > bestMonth.activeDays || (ad === bestMonth.activeDays && m.total > bestMonth.sessions))) bestMonth = { start: m.start, sessions: m.total, activeDays: ad }; }
  // quietest: only whole months (not the one tracking began in, not one still going)
  const full = months.filter((m) => m.start >= from && (finished || m.start.slice(0, 7) < today.slice(0, 7)));
  const quiet = full.length >= 3 ? full.reduce((a, b) => (b.total < a.total ? b : a)) : null;
  const quietMonth = quiet ? { start: quiet.start, sessions: quiet.total } : null;

  // breaks between sessions
  let longestBreak: Run | null = null;
  for (let i = 1; i < activeDates.length; i++) {
    const gap = daysBetween(activeDates[i - 1], activeDates[i]) - 1;
    if (gap > 0 && (!longestBreak || gap > longestBreak.length)) longestBreak = { length: gap, start: addDays(activeDates[i - 1], 1), end: addDays(activeDates[i], -1) };
  }

  // big days
  const byDay = new Map<string, Sess[]>();
  for (const x of sess) byDay.set(x.date, [...(byDay.get(x.date) ?? []), x]);
  let busiestDay: Review["busiestDay"] = null;
  for (const [date, xs] of byDay) if (xs.length > 1 && (!busiestDay || xs.length > busiestDay.n)) busiestDay = { date, n: xs.length, whats: xs.map((x) => x.what) };
  const timed = sess.filter((x) => x.mins);
  const longest = timed.reduce<Sess | null>((a, b) => (!a || (b.mins ?? 0) > (a.mins ?? 0) ? b : a), null);
  const longestSession = longest && longest.mins ? { date: longest.date, what: longest.what, mins: Math.round(longest.mins) } : null;

  // activity types
  const counts: Partial<Record<GroupKey, number>> = {};
  for (const x of sess) counts[x.group] = (counts[x.group] ?? 0) + 1;
  const groups = orderGroups(counts).filter((k) => counts[k]).map((k) => ({ key: k, label: groupInfo(k).label, color: groupInfo(k).color, count: counts[k] as number, pct: Math.round(((counts[k] as number) / sess.length) * 100) }));

  // ski
  const tourEntries = sess.filter((x) => x.group === "tour" && x.entry?.kind === "tour");
  const tourSess = sess.filter((x) => x.group === "tour");
  const biggestTour = tourSess.reduce<Sess | null>((a, b) => (b.vert > (a?.vert ?? 0) ? b : a), null);
  const rt = activityTotals("resort", sess, data.activities);

  // favourite gym workouts (named ones, not "Gym session" from the watch)
  const fav = new Map<string, number>();
  for (const x of sess) if (x.group === "gym" && x.entry) fav.set(x.what.trim(), (fav.get(x.what.trim()) ?? 0) + 1);
  const favorites = [...fav.entries()].map(([what, n]) => ({ what, n })).filter((f) => f.n >= 2).sort((a, b) => b.n - a.n).slice(0, 3);

  // pain: sessions in the green, and flare-ups of the main area
  const painted = sess.filter((x) => x.entry?.pain_during != null);
  const green = painted.filter((x) => (x.entry?.pain_during as number) <= 3);
  const af = areaFlares(data, today);
  const main = af.find((a) => a.isPrimary) ?? af[0];
  let flares = 0, flareDays = 0, calmRun: Run | null = null;
  if (main) {
    const eps = main.episodes.filter((e) => e.end >= from && e.start <= to);
    flares = eps.length;
    const fd = main.series.filter((p) => p.date >= from && p.date <= to && p.pain >= FLARE_AT).map((p) => p.date);
    flareDays = fd.length;
    // longest calm stretch: between flare days (and the edges of the period), only once pain was being tracked
    const startTracking = main.series.find((p) => p.date >= from)?.date;
    if (startTracking && startTracking <= to) {
      const marks = [addDays(startTracking, -1), ...fd, addDays(to, 1)];
      for (let i = 1; i < marks.length; i++) {
        const len = daysBetween(marks[i - 1], marks[i]) - 1;
        if (len > 0 && (!calmRun || len > calmRun.length)) calmRun = { length: len, start: addDays(marks[i - 1], 1), end: addDays(marks[i], -1) };
      }
    }
  }

  const win: Window = { start: from, end: to, weeks, spanWeeks: weeks, buckets: weeks, clamped: false, rangeStart: from };
  return {
    period, from, to, finished, days, sess, win, months,
    sessions: sess.length, activeDays: activeDates.length, weeks, activeWeeks: weekKeys.length,
    minutes: Math.round(timed.reduce((a, x) => a + (x.mins ?? 0), 0)), timed: timed.length,
    miles: sess.reduce((a, x) => a + x.miles, 0),
    groups, variety: groups.filter((g) => g.key !== "other").length,
    dayStreak, weekStreak, steadyStretch, bestWeek, bestMonth, quietMonth, longestBreak, busiestDay, longestSession,
    tours: {
      count: tourSess.length, vert: tourSess.reduce((a, x) => a + x.vert, 0),
      biggest: biggestTour && biggestTour.vert ? { date: biggestTour.date, vert: biggestTour.vert } : null,
      withNextAm: tourEntries.filter((x) => x.entry?.pain_next_am != null).length,
      cleanMornings: tourEntries.filter((x) => x.entry?.pain_next_am === 0).length,
    },
    resort: { days: rt.sessions, downFt: rt.downFt, biggestDownFt: rt.biggestDownFt, topMph: rt.topMph },
    favorites,
    pain: { painted: painted.length, green: green.length, flares, flareDays, calmRun, area: main?.area.name ?? null },
  };
}
