import type { AppData, LogEntry, PainArea, PainCheck, Workout } from "./types";
import { addDays } from "./rules";
import { parseISO as parse, toISO as iso } from "./format";

export type RangeKey = "1w" | "4w" | "13w" | "52w" | "max";
export const RANGES: { key: RangeKey; label: string; weeks: number }[] = [
  { key: "4w", label: "4 weeks", weeks: 4 },
  { key: "13w", label: "Quarter", weeks: 13 },
  { key: "52w", label: "Year", weeks: 52 },
  { key: "max", label: "Max", weeks: 0 }, // everything since the first tracked day
];
/** Body: the same ranges plus a week, with "Month" for the 4 weeks. */
export const BODY_RANGES: { key: RangeKey; label: string; weeks: number }[] = [
  { key: "1w", label: "Week", weeks: 1 },
  { key: "4w", label: "Month", weeks: 4 },
  ...RANGES.slice(1),
];

/** Monday of the week containing the date */
export const weekStart = (isoDate: string) => {
  const d = parse(isoDate);
  const dow = (d.getDay() + 6) % 7; // Mon=0
  d.setDate(d.getDate() - dow);
  return iso(d);
};

const isSession = (e: LogEntry) => e.kind === "workout" || e.kind === "tour";

const CATEGORY_LABEL: Record<string, string> = {
  SKI: "Ski prep", CC: "Circuits", EZ: "Easy days", STR: "Strength", TRV: "Travel", SURF: "Surf prep", ATX: "Austin",
  TOUR: "Tours", CARDIO: "Run / bike / hike", OTHER: "Other", CUSTOM: "Custom",
};
export function categoryOf(e: LogEntry, workouts: Workout[]): string {
  if (e.kind === "tour") return "TOUR";
  const w = e.workout_id ? workouts.find((x) => x.id === e.workout_id) : undefined;
  if (w) return w.category;
  if (/^(run|bike|hike)$/i.test(e.what)) return "CARDIO";
  return "OTHER";
}
export const categoryLabel = (c: string) => CATEGORY_LABEL[c] ?? c;

// ---------- activity groups: the "versatility" view. One colour per group, always the same one.
// Families share a hue and sit side by side, in this order: gym (purple) / ski (blues: resort, backcountry) /
// on foot (oranges: run, hike) / bike (red, its own) / swim + other (greys). Other always goes last. ----------
export type GroupKey = "gym" | "tour" | "resort" | "bike" | "run" | "hike" | "swim" | "other";
export type FamilyKey = "gym" | "ski" | "foot" | "bike" | "misc";
export const GROUPS: { key: GroupKey; label: string; color: string; family: FamilyKey }[] = [
  { key: "gym", label: "Gym & strength", color: "var(--gymc)", family: "gym" },
  { key: "resort", label: "Resort ski", color: "var(--ski2)", family: "ski" },
  { key: "tour", label: "Backcountry ski", color: "var(--ski1)", family: "ski" },
  { key: "run", label: "Run", color: "var(--car1)", family: "foot" },
  { key: "hike", label: "Hike", color: "var(--car2)", family: "foot" },
  { key: "bike", label: "Bike", color: "var(--bikec)", family: "bike" },
  { key: "swim", label: "Swim", color: "var(--swimc)", family: "misc" },
  { key: "other", label: "Other", color: "var(--othc)", family: "misc" },
];
/** Groups in display order: families stay fixed, and inside the ski and on-foot families the most frequent goes first. */
export function orderGroups(counts: Partial<Record<GroupKey, number>>): GroupKey[] {
  const idx = (k: GroupKey) => GROUPS.findIndex((g) => g.key === k);
  const fam = (k: GroupKey) => groupInfo(k).family;
  const famIdx = (k: GroupKey) => GROUPS.findIndex((g) => g.family === fam(k));
  const byFreq = (k: GroupKey) => fam(k) === "ski" || fam(k) === "foot";
  return GROUPS.map((g) => g.key).sort((a, b) =>
    famIdx(a) - famIdx(b) || (byFreq(a) ? (counts[b] ?? 0) - (counts[a] ?? 0) : 0) || idx(a) - idx(b));
}
export const groupInfo = (k: GroupKey) => GROUPS.find((g) => g.key === k)!;

/** Which kind of activity an entry is. Library workouts are gym; the rest is read from what was logged. */
export function groupOf(e: Pick<LogEntry, "kind" | "what" | "workout_id">, workouts: Pick<Workout, "id" | "name">[]): GroupKey {
  if (e.kind === "tour") return "tour";
  if (e.workout_id && workouts.some((w) => w.id === e.workout_id)) return "gym";
  const w = e.what.toLowerCase();
  if (workouts.some((x) => x.name.toLowerCase() === w)) return "gym";
  if (/backcountry|splitboard/.test(w)) return "tour";
  if (/\bski/.test(w) || /resort/.test(w)) return "resort";
  if (/recover|mobility|stretch/.test(w)) return "gym"; // "Touring - Recovery" is exercises, not a tour
  if (/\btour|\bskin/.test(w)) return "tour";
  if (/bike|cycl|mtb/.test(w)) return "bike";
  if (/\brun|jog/.test(w)) return "run";
  if (/hike|walk/.test(w)) return "hike";
  if (/swim/.test(w)) return "swim";
  // gym covers strength and general cardio: named strength sessions ("Heavy Shoulders Legs", "Full Body"), Cardio, HIIT
  if (/strength|gym|lift|rings|yoga|core|full body|upper|lower|legs|shoulder|arms|chest|back|push|pull|squat|deadlift|kettlebell|\bkb\b|circuit|hiit|cardio|elliptical|\brow|stair/.test(w)) return "gym";
  return "other";
}

/** One thing you did: a logged session, or a watch strength session on a day nothing was logged for it. */
export type Sess = { id: string; date: string; what: string; group: GroupKey; vert: number; miles: number; fromWatch: boolean; entry?: LogEntry; mins?: number };

export type Window = {
  start: string;       // first day shown: never earlier than the first tracked day
  end: string;
  weeks: number;       // nominal length of the range (4 / 13 / 52): what "the weeks before" compares against
  spanWeeks: number;   // weeks the window actually covers: the nominal length, or less when tracking began inside it (for per-week averages)
  buckets: number;     // Monday-aligned week columns from `start` to `end`
  clamped: boolean;    // true when tracking began inside the range
  rangeStart: string;  // where the range would start if we had the data
};

/** The first day anything was tracked: a session, a pain check or a daily check-in. */
export function firstTrackedDay(data: AppData): string | null {
  const days = [...data.log.map((e) => e.date), ...data.checks.map((c) => c.date), ...data.checkins.map((c) => c.date)];
  return days.length ? days.reduce((m, d) => (d < m ? d : m)) : null;
}

/** Weeks from start to today, the same way for every range, so Year matches Max until there's a year of history. */
const weeksSince = (start: string, today: string) => Math.max(1, Math.ceil((+parse(today) - +parse(start)) / (7 * 86400000)));

export function windowFor(range: RangeKey, today: string, first: string | null): Window {
  if (range === "max") {
    const start = first ?? today;
    const buckets = Math.round((+parse(weekStart(today)) - +parse(weekStart(start))) / (7 * 86400000)) + 1;
    const weeks = weeksSince(start, today);
    return { start, end: today, weeks, spanWeeks: weeks, buckets, clamped: false, rangeStart: start };
  }
  const weeks = BODY_RANGES.find((r) => r.key === range)!.weeks;
  const rangeStart = addDays(today, -(weeks * 7 - 1));
  const clamped = !!first && first > rangeStart;
  const start = clamped ? (first as string) : rangeStart;
  const buckets = Math.round((+parse(weekStart(today)) - +parse(weekStart(start))) / (7 * 86400000)) + 1;
  return { start, end: today, weeks, spanWeeks: clamped ? Math.min(weeks, weeksSince(start, today)) : weeks, buckets, clamped, rangeStart };
}

export type WeekBucket = { start: string; count: number; names: string[] };
export type Stats = {
  win: Window;
  sessions: LogEntry[];
  prevSessions: LogEntry[] | null;
  weekly: WeekBucket[];
  activeDays: number;
  totalDays: number;
  greenPct: number | null;
  greenN: number;
  paintedN: number;
  avgPain: number | null;
  streak: number;
  vert: number;
  tours: LogEntry[];
  mix: { cat: string; label: string; count: number }[];
  perDay: Map<string, string[]>;
  painSessions: { date: string; p: number }[];
  // versatility
  sess: Sess[];                                  // every session in the window, logged or from the watch
  groupRows: GroupRow[];                         // one row per activity type, grouped by family (orderGroups)
  series: Bucket[];                              // sessions per week (or per month on long ranges), split by type
  bucket: "week" | "month";
  variety: number;                               // how many different types in the window
  top: { label: string; pct: number } | null;
  dormant: { label: string; days: number }[];    // types you do, but not in the last 4 weeks
  perDayGroups: Map<string, GroupKey[]>;
};
export type GroupRow = { key: GroupKey; label: string; color: string; family: FamilyKey; count: number; whats: { what: string; n: number }[]; pct: number; lastDate: string | null; daysAgo: number | null; vert: number; miles: number };
export type Bucket = { start: string; label: string; counts: Partial<Record<GroupKey, number>>; total: number; mins: number; timed: number; vert: number; miles: number };

const minsIn = (notes: string) => Number(/(\d+) min/.exec(notes)?.[1] ?? 0);
const milesIn = (notes: string) => Number(/([\d.]+) mi\b/.exec(notes)?.[1] ?? 0);

/** Every session, with watch-only gym sessions added for the days nothing gym-like was logged. */
export function allSessions(data: AppData): Sess[] {
  const byEntry = new Map((data.activities ?? []).filter((a) => a.log_entry_id).map((a) => [a.log_entry_id as string, a]));
  // time: the linked watch activity, else "N min" in the notes
  const out: Sess[] = data.log.filter(isSession).map((e) => { const a = byEntry.get(e.id); return { id: e.id, date: e.date, what: e.what, group: groupOf(e, data.workouts), vert: e.kind === "tour" ? e.vert_ft ?? 0 : 0, miles: milesIn(e.notes ?? ""), fromWatch: (e.notes ?? "").startsWith("Garmin"), entry: e, mins: a?.seconds ? a.seconds / 60 : minsIn(e.notes ?? "") }; });
  const gymDays = new Set(out.filter((x) => x.group === "gym").map((x) => x.date));
  for (const a of data.activities ?? []) {
    if (a.name !== "Strength" || a.log_entry_id || gymDays.has(a.date)) continue; // linked to a log entry: already counted
    gymDays.add(a.date); // two watch sessions on one day count once
    out.push({ id: `act-${a.id}`, date: a.date, what: "Gym session", group: "gym", vert: 0, miles: 0, fromWatch: true, mins: a.seconds ? a.seconds / 60 : 0 });
  }
  return out;
}

export function computeStats(data: AppData, range: RangeKey, today: string): Stats {
  const { log, workouts } = data;
  const first = firstTrackedDay(data);
  const win = windowFor(range, today, first);
  const inWin = (e: LogEntry) => e.date >= win.start && e.date <= win.end;
  const sessions = log.filter((e) => isSession(e) && inWin(e));

  // previous period of the same length (for deltas): only when tracking started before it began
  const prevStart = addDays(win.rangeStart, -7 * win.weeks);
  const prevSessions = first && first <= prevStart
    ? log.filter((e) => isSession(e) && e.date >= prevStart && e.date < win.rangeStart)
    : null;

  const weekly: WeekBucket[] = Array.from({ length: win.buckets }, (_, i) => ({ start: addDays(weekStart(win.start), 7 * i), count: 0, names: [] }));
  const perDay = new Map<string, string[]>();
  for (const e of sessions) {
    const b = weekly.find((w) => w.start === weekStart(e.date));
    if (b) { b.count++; b.names.push(e.what); }
    perDay.set(e.date, [...(perDay.get(e.date) ?? []), e.what]);
  }

  const painted = sessions.filter((e) => e.pain_during != null);
  const green = painted.filter((e) => (e.pain_during as number) <= 3);
  const avgPain = painted.length ? painted.reduce((s, e) => s + (e.pain_during as number), 0) / painted.length : null;

  // weekly streak: consecutive weeks (ending this week, or last week if this one is still empty) with >= 1 session
  const hasWeek = new Set(log.filter(isSession).map((e) => weekStart(e.date)));
  let cursor = weekStart(today);
  if (!hasWeek.has(cursor)) cursor = addDays(cursor, -7);
  let streak = 0;
  while (hasWeek.has(cursor)) { streak++; cursor = addDays(cursor, -7); }

  const tours = sessions.filter((e) => e.kind === "tour").sort((a, b) => (a.date < b.date ? 1 : -1));
  const counts = new Map<string, number>();
  for (const e of sessions) counts.set(categoryOf(e, workouts), (counts.get(categoryOf(e, workouts)) ?? 0) + 1);
  const mix = [...counts.entries()].map(([cat, count]) => ({ cat, label: categoryLabel(cat), count })).sort((a, b) => b.count - a.count);

  // versatility: every session in the window (incl. watch gym), by type
  const everything = allSessions(data);
  const sess = everything.filter((x) => x.date >= win.start && x.date <= win.end);
  const bucket: "week" | "month" = win.weeks > 13 && win.buckets > 14 ? "month" : "week";
  const keyOf = (d: string) => (bucket === "week" ? weekStart(d) : d.slice(0, 7) + "-01");
  const series: Bucket[] = [];
  if (bucket === "week") for (let i = 0; i < win.buckets; i++) { const st = addDays(weekStart(win.start), 7 * i); series.push({ start: st, label: st, counts: {}, total: 0, mins: 0, timed: 0, vert: 0, miles: 0 }); }
  else {
    const a = parse(win.start), b = parse(win.end);
    for (let y = a.getFullYear(), m = a.getMonth(); y < b.getFullYear() || (y === b.getFullYear() && m <= b.getMonth()); m++) { if (m > 11) { m = 0; y++; } const st = `${y}-${String(m + 1).padStart(2, "0")}-01`; series.push({ start: st, label: st, counts: {}, total: 0, mins: 0, timed: 0, vert: 0, miles: 0 }); if (y === b.getFullYear() && m === b.getMonth()) break; }
  }
  for (const x of sess) { const b = series.find((r) => r.start === keyOf(x.date)); if (b) { b.counts[x.group] = (b.counts[x.group] ?? 0) + 1; b.total++; b.vert += x.vert; b.miles += x.miles; if (x.mins) { b.mins += x.mins; b.timed++; } } }
  const lastBy = new Map<GroupKey, string>();
  for (const x of everything) if (x.date <= today && (lastBy.get(x.group) ?? "") < x.date) lastBy.set(x.group, x.date);
  const total = sess.length;
  const groupCounts: Partial<Record<GroupKey, number>> = {};
  for (const x of sess) groupCounts[x.group] = (groupCounts[x.group] ?? 0) + 1;
  const order = orderGroups(groupCounts);
  const groupRows: GroupRow[] = order.map(groupInfo).map((g) => {
    const mine = sess.filter((x) => x.group === g.key);
    const last = lastBy.get(g.key) ?? null;
    const names = new Map<string, number>();
    if (g.key === "other") for (const x of mine) names.set(x.what.trim() || "Untitled", (names.get(x.what.trim() || "Untitled") ?? 0) + 1);
    const whats = [...names.entries()].map(([what, n]) => ({ what, n })).sort((a, b) => b.n - a.n);
    return { key: g.key, label: g.label, color: g.color, family: g.family, whats, count: mine.length, pct: total ? Math.round((mine.length / total) * 100) : 0, lastDate: last, daysAgo: last ? Math.round((+parse(today) - +parse(last)) / 86400000) : null, vert: mine.reduce((a, x) => a + x.vert, 0), miles: mine.reduce((a, x) => a + x.miles, 0) };
  }).filter((r) => r.count > 0);
  const recentCut = addDays(today, -27);
  const doneRecently = new Set(everything.filter((x) => x.date >= recentCut && x.date <= today).map((x) => x.group));
  const dormant = GROUPS.filter((g) => g.key !== "other" && lastBy.has(g.key) && !doneRecently.has(g.key)).map((g) => ({ label: g.label, days: Math.round((+parse(today) - +parse(lastBy.get(g.key) as string)) / 86400000) })).sort((a, b) => a.days - b.days);
  const perDayGroups = new Map<string, GroupKey[]>();
  for (const x of sess) perDayGroups.set(x.date, [...(perDayGroups.get(x.date) ?? []), x.group]);

  return {
    sess, groupRows, series, bucket, perDayGroups, dormant,
    variety: new Set(sess.map((x) => x.group).filter((g) => g !== "other")).size,
    top: groupRows.length ? (({ label, pct }) => ({ label, pct }))(groupRows.reduce((a, b) => (b.count > a.count ? b : a))) : null,
    win, sessions, prevSessions, weekly,
    activeDays: new Set(sessions.map((e) => e.date)).size,
    totalDays: Math.round((+parse(win.end) - +parse(win.start)) / 86400000) + 1,
    greenPct: painted.length ? Math.round((green.length / painted.length) * 100) : null,
    greenN: green.length, paintedN: painted.length, avgPain, streak,
    vert: tours.reduce((s, e) => s + (e.vert_ft ?? 0), 0), tours, mix, perDay,
    painSessions: painted.map((e) => ({ date: e.date, p: e.pain_during as number })),
  };
}

export function areaSeries(area: PainArea, checks: PainCheck[], win: Window) {
  const pts = checks.filter((c) => c.area_id === area.id && c.date >= win.start && c.date <= win.end).sort((a, b) => (a.date < b.date ? -1 : 1));
  return pts;
}

// ---------- per-activity stats (History > ski sections). One totals shape for every activity type; each type picks
// the tiles that mean something for it (TILE_SETS), so more types can get a card later by adding a tile set. ----------
export type ActivityTotals = {
  group: GroupKey; sessions: number; withWatch: number;
  upFt: number; downFt: number; runs: number; runDays: number; miles: number; minutes: number; timedSessions: number;
  topMph: number | null; biggestUpFt: number; biggestDownFt: number; mostRuns: number;
};
const M_TO_FT = 3.28084, MS_TO_MPH = 2.23694;

/** Totals for one activity type over the sessions given (already cut to the window), using the watch activity linked to each entry. */
export function activityTotals(group: GroupKey, sess: Sess[], activities: AppData["activities"]): ActivityTotals {
  const byEntry = new Map((activities ?? []).filter((a) => a.log_entry_id).map((a) => [a.log_entry_id as string, a]));
  const t: ActivityTotals = { group, sessions: 0, withWatch: 0, upFt: 0, downFt: 0, runs: 0, runDays: 0, miles: 0, minutes: 0, timedSessions: 0, topMph: null, biggestUpFt: 0, biggestDownFt: 0, mostRuns: 0 };
  for (const x of sess) {
    if (x.group !== group) continue;
    t.sessions++;
    const a = x.entry ? byEntry.get(x.entry.id) : undefined;
    if (a) t.withWatch++;
    const up = x.entry?.vert_ft ?? (a?.ascent_m ? Math.round(a.ascent_m * M_TO_FT) : 0);
    const down = a?.descent_m ? Math.round(a.descent_m * M_TO_FT) : 0;
    const miles = a?.meters ? a.meters / 1609.34 : x.miles;
    const mins = a?.seconds ? a.seconds / 60 : minsIn(x.entry?.notes ?? "");
    t.upFt += up; t.downFt += down; t.miles += miles;
    if (mins) { t.minutes += mins; t.timedSessions++; }
    t.biggestUpFt = Math.max(t.biggestUpFt, up); t.biggestDownFt = Math.max(t.biggestDownFt, down);
    if (a?.runs != null) { t.runs += a.runs; t.runDays++; t.mostRuns = Math.max(t.mostRuns, a.runs); }
    if (a?.max_speed) t.topMph = Math.max(t.topMph ?? 0, Math.round(a.max_speed * MS_TO_MPH));
  }
  return t;
}

export type StatCell = { label: string; value: string; sub?: string };
const n0 = (v: number) => Math.round(v).toLocaleString("en-US");
const hrs = (mins: number) => (mins >= 90 ? `${(mins / 60).toFixed(1)} h` : `${Math.round(mins)} min`);
const avg = (total: number, n: number) => (n ? total / n : 0);

/** The tiles each activity type shows. Missing data (no watch file yet) shows "-" rather than a misleading 0. */
export const TILE_SETS: Partial<Record<GroupKey, { unit: string; cells: (t: ActivityTotals) => StatCell[] }>> = {
  tour: {
    unit: "tour",
    cells: (t) => [
      { label: "Tours", value: String(t.sessions) },
      { label: "Vert up", value: `${n0(t.upFt)} ft`, sub: t.sessions ? `avg ${n0(avg(t.upFt, t.sessions))} ft` : undefined },
      { label: "Biggest day", value: t.biggestUpFt ? `${n0(t.biggestUpFt)} ft` : "-" },
      { label: "Distance", value: t.miles ? `${t.miles.toFixed(1)} mi` : "-", sub: t.miles ? `avg ${avg(t.miles, t.sessions).toFixed(1)} mi` : undefined },
      { label: "Time", value: t.minutes ? hrs(t.minutes) : "-", sub: t.timedSessions ? `avg ${hrs(avg(t.minutes, t.timedSessions))}` : undefined },
      { label: "Vert down", value: t.downFt ? `${n0(t.downFt)} ft` : "-", sub: t.withWatch ? `from ${t.withWatch} watch file${t.withWatch === 1 ? "" : "s"}` : undefined },
      { label: "Top speed", value: t.topMph ? `${t.topMph} mph` : "-" },
    ],
  },
  resort: {
    unit: "day",
    cells: (t) => [
      { label: "Days", value: String(t.sessions) },
      { label: "Vert down", value: t.downFt ? `${n0(t.downFt)} ft` : "-", sub: t.withWatch ? `avg ${n0(avg(t.downFt, t.withWatch))} ft a day` : undefined },
      { label: "Runs", value: t.runDays ? n0(t.runs) : "-", sub: t.runDays ? `avg ${avg(t.runs, t.runDays).toFixed(1)} a day · most ${t.mostRuns}` : undefined },
      { label: "Biggest day", value: t.biggestDownFt ? `${n0(t.biggestDownFt)} ft` : "-" },
      { label: "Distance", value: t.miles ? `${t.miles.toFixed(1)} mi` : "-", sub: t.miles ? `avg ${avg(t.miles, t.sessions).toFixed(1)} mi` : undefined },
      { label: "Time", value: t.minutes ? hrs(t.minutes) : "-", sub: t.timedSessions ? `avg ${hrs(avg(t.minutes, t.timedSessions))}` : undefined },
      { label: "Top speed", value: t.topMph ? `${t.topMph} mph` : "-" },
    ],
  },
};

/** Recent half vs the earlier half of the finished buckets (the current one is still filling in, so it's left out). */
export function trendOf(values: number[]): { pct: number; dir: "up" | "down" | "flat"; fromZero?: boolean } | null {
  const done = values.slice(0, -1);
  if (done.length < 4) return null;
  const half = Math.floor(done.length / 2);
  const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const a = avg(done.slice(0, done.length - half)), b = avg(done.slice(-half));
  if (!a && !b) return null;
  if (!a) return { pct: 100, dir: "up", fromZero: true };
  const pct = Math.round(((b - a) / a) * 100);
  return { pct, dir: Math.abs(pct) < 10 ? "flat" : pct > 0 ? "up" : "down" };
}
