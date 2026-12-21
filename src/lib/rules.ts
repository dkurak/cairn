import type { AppData, LogEntry, PainArea, PainCheck, Plan, PlanItem, PlanState, Workout } from "./types";

/**
 * The user's time zone, if one is set: the Profile's time zone (migration 0018), and on the server the browser's
 * zone from the "tz" cookie when the profile has none. AppProvider wires it in the browser, src/lib/requestTz.ts on the server.
 */
export const userTz: { get?: () => string | null | undefined } = {};
/** YYYY-MM-DD for a moment in an IANA time zone, or undefined if the zone isn't valid. */
export const dateInTz = (tz: string, at = new Date()) => {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  } catch {
    return undefined;
  }
};
/** The device's own IANA time zone (browser or server). */
export const deviceTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
/**
 * Today in the user's local time: their Profile time zone, else the device's. On the server (Vercel runs in UTC)
 * the device is the browser that sent the request, so an evening session doesn't land on tomorrow.
 */
export const todayISO = () => {
  const tz = userTz.get?.();
  const set = tz ? dateInTz(tz) : undefined;
  if (set) return set;
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};
export const round50 = (n: number) => Math.round(n / 50) * 50;
export const painClass = (p: number | null) => (p == null ? "" : p <= 3 ? "g" : p <= 6 ? "w" : "b");

const byNewest = (a: LogEntry, b: LogEntry) =>
  a.date === b.date ? (a.created_at < b.created_at ? 1 : -1) : a.date < b.date ? 1 : -1;

export const sortedLog = (log: LogEntry[]) => [...log].sort(byNewest);
export const tours = (log: LogEntry[]) => sortedLog(log).filter((e) => e.kind === "tour");
export const primaryArea = (areas: PainArea[]) => areas.find((a) => a.is_primary && a.active);
export const checksFor = (checks: PainCheck[], areaId: string) =>
  checks.filter((c) => c.area_id === areaId).sort((a, b) => (a.date < b.date ? 1 : -1));
export const checkOn = (checks: PainCheck[], areaId: string, date: string) => checks.find((c) => c.area_id === areaId && c.date === date);

/** "down 2 vs last week" style summary: latest check vs the one closest to 7 days earlier. */
export function trendNote(checks: PainCheck[], areaId: string): string {
  const list = checksFor(checks, areaId);
  if (list.length < 2) return list.length ? "first check" : "no checks yet";
  const latest = list[0];
  const target = new Date(latest.date + "T12:00:00");
  target.setDate(target.getDate() - 7);
  const t = target.toISOString().slice(0, 10);
  const prev = list.slice(1).reduce((best, c) => (Math.abs(+new Date(c.date) - +new Date(t)) < Math.abs(+new Date(best.date) - +new Date(t)) ? c : best));
  const d = latest.pain - prev.pain;
  const span = Math.round((+new Date(latest.date) - +new Date(prev.date)) / 86400000);
  const vs = span >= 6 ? "vs last week" : `vs ${span} day${span === 1 ? "" : "s"} ago`;
  return d === 0 ? `same ${vs}` : `${d < 0 ? "down" : "up"} ${Math.abs(d)} ${vs}`;
}

export function planOf(data: Pick<AppData, "plans" | "state">, which: "home" | "travel" | "calm"): Plan | undefined {
  const { plans, state } = data;
  if (which === "home") return plans.find((p) => p.id === state.active_home_plan_id) ?? plans.find((p) => p.kind === "home" && p.owner_id);
  if (which === "travel") return plans.find((p) => p.id === state.active_travel_plan_id) ?? plans.find((p) => p.kind === "travel" && p.owner_id);
  return plans.find((p) => p.kind === "calm" && p.owner_id);
}

export const activePlan = (data: Pick<AppData, "plans" | "state">) =>
  planOf(data, data.state.travel ? "travel" : "home");
export const doneMap = (s: PlanState) => (s.travel ? s.travel_done : s.done) ?? {};

/** Next workout in a rotation after the last one logged (CC01 > CC05 > ...). */
export function nextInCycle(ids: string[], workouts: Workout[], log: LogEntry[]): string {
  const names = ids.map((id) => workouts.find((w) => w.id === id)?.name);
  const last = sortedLog(log).find((e) => e.kind === "workout" && names.includes(e.what));
  if (!last) return ids[0];
  return ids[(names.indexOf(last.what) + 1) % ids.length];
}

export function itemWorkoutIds(item: PlanItem, workouts: Workout[], log: LogEntry[]): string[] {
  if (item.cycle && item.workout_ids.length) return [nextInCycle(item.workout_ids, workouts, log)];
  return item.workout_ids;
}

export type UpNext =
  | { type: "calm"; item: PlanItem }
  | { type: "item"; item: PlanItem }
  | { type: "complete" }
  | { type: "empty" };

export function upNext(data: AppData): UpNext {
  const { state } = data;
  if (state.phase === "calm") {
    const calm = planOf(data, "calm");
    if (calm?.items[0]) return { type: "calm", item: calm.items[0] };
  }
  const plan = activePlan(data);
  if (!plan?.items.length) return { type: "empty" };
  const dm = doneMap(state);
  const item = plan.items.find((i) => !dm[i.key]);
  return item ? { type: "item", item } : { type: "complete" };
}

export type GreenLight = { tone: "good" | "warn" | "bad"; title: string; body: string } | null;

/** Tour green light, based on the latest tour (rules from CLAUDE.md). */
export function greenLight(state: PlanState, log: LogEntry[], touring: boolean): GreenLight {
  if (!touring && !tours(log).length) return null;
  if (state.phase === "calm")
    return { tone: "bad", title: "No tours yet", body: 'Calm-down first. When everyday pain is 3/10 or less, tap "start the plan" in Up next.' };
  const t = tours(log)[0];
  if (!t)
    return { tone: "good", title: "Start at 1,000-1,500 ft", body: "Start small, then add 20-25% a week if the pain is gone the next morning." };
  const v = t.vert_ft ?? 0;
  if (t.pain_during != null && t.pain_during > 3)
    return { tone: "bad", title: "Step back: 1,000-1,500 ft", body: `Last tour hit ${t.pain_during}/10. Stay in the green zone (3 or less) before adding vert.` };
  if (t.pain_next_am == null) return null; // waiting on the morning-after hip check
  if (t.pain_next_am > 0)
    return { tone: "warn", title: `Hold at ${v ? round50(v).toLocaleString() : "the same"} ft`, body: `Pain was still there the next morning (${t.pain_next_am}/10). Repeat before adding.` };
  return {
    tone: "good",
    title: `Green light: ${round50(v * 1.2).toLocaleString()}-${round50(v * 1.25).toLocaleString()} ft`,
    body: "Last tour was clean during and the next morning. Add 20-25%.",
  };
}

/** The next tour's vert target as numbers (same rules as greenLight, for charts): null while waiting on the morning-after check. */
export function nextTourTarget(log: LogEntry[]): { lo: number; hi: number; tone: "good" | "warn" | "bad" } | null {
  const t = tours(log)[0];
  if (!t) return { lo: 1000, hi: 1500, tone: "good" };
  const v = t.vert_ft ?? 0;
  if (t.pain_during != null && t.pain_during > 3) return { lo: 1000, hi: 1500, tone: "bad" };
  if (t.pain_next_am == null || !v) return null;
  if (t.pain_next_am > 0) return { lo: round50(v), hi: round50(v), tone: "warn" };
  return { lo: round50(v * 1.2), hi: round50(v * 1.25), tone: "good" };
}

/** Plans are sequences, not dates: project the remaining items onto upcoming days (one per day, after today's Up next). */
export function projectedItems(data: AppData): PlanItem[] {
  const n = upNext(data);
  const plan = activePlan(data);
  if (!plan) return [];
  const dm = doneMap(data.state);
  const skipKey = n.type === "item" ? n.item.key : null;
  return plan.items.filter((i) => !dm[i.key] && i.key !== skipKey);
}

export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

/** A weekday label ("Sat") is kept when that day is at most this many days off; further off it is a missed day, and the plan just moves on. */
const WEEKDAY_SLACK = 2;
/**
 * The day a plan item is written for, on or after `from`: "Sat 12/5" is Dec 5; "Sat" is the coming Saturday if it's within
 * WEEKDAY_SLACK days. No label, a date already gone or a weekday further off: null (it just goes next).
 */
export function labelDate(it: PlanItem, from: string): string | null {
  const label = it.day.trim().toLowerCase();
  const md = /(\d{1,2})\/(\d{1,2})/.exec(label);
  if (md) {
    let y = Number(from.slice(0, 4));
    const mo = Number(md[1]);
    if (mo < Number(from.slice(5, 7)) - 6) y++; // "1/3" written in December is next year
    const d = `${y}-${String(mo).padStart(2, "0")}-${String(Number(md[2])).padStart(2, "0")}`;
    return d >= from ? d : null;
  }
  const dow = DOW3.indexOf(label.slice(0, 3));
  if (dow < 0) return null;
  for (let k = 0; k <= WEEKDAY_SLACK; k++) { const d = addDays(from, k); if (new Date(d + "T12:00:00").getDay() === dow) return d; }
  return null;
}
/** Put the items still to do on the days after `today`, in order: an item written for a day goes on that day, the rest on the next free day. */
export function placeItems(items: PlanItem[], today: string): Map<string, PlanItem> {
  const out = new Map<string, PlanItem>();
  let c = addDays(today, 1);
  for (const it of items) {
    const d = labelDate(it, c) ?? c;
    out.set(d, it);
    c = addDays(d, 1);
  }
  return out;
}
/** Up next is written for a later day (e.g. "Sat 12/5" on a Friday): today is free. */
export const waitingFor = (it: PlanItem, today: string) => { const d = labelDate(it, today); return d && d > today ? d : null; };

/** What "Log a workout" should start on: the last workout they logged, else the first thing in their plan, else the first in the library. */
export function defaultWorkoutName(data: Pick<AppData, "log" | "plans" | "state" | "workouts">): string {
  const last = sortedLog(data.log).find((e) => e.kind === "workout");
  if (last) return last.what;
  const plan = activePlan(data);
  const id = plan?.items.flatMap((i) => i.workout_ids)[0];
  const w = data.workouts.find((x) => x.id === id) ?? data.workouts[0];
  return w?.name ?? "Other";
}

// ---------- which plan item a logged session is ----------

/** Lift-served skiing: a real ski session (not a tour, never a rest day), logged under this name by hand, the coach and the watch import. */
export const RESORT = "Resort ski";

/** Activities a plan item can name in its title without a library workout ("Easy run 20-30 min", "Stairwell repeats"). */
const PLAN_KEYWORDS = ["run", "jog", "bike", "hike", "swim", "walk", "ski", "resort", "stair"] as const;

/** Does a logged "what" (a workout name, "Tour", "Rest", "Run"...) fit this plan item? */
export function itemMatches(it: PlanItem, what: string, workouts: Workout[], log: LogEntry[]): boolean {
  const w = what.trim().toLowerCase();
  if (it.kind === "rest") return w === "rest";
  if (it.kind === "tour") return w === "tour";
  const names = itemWorkoutIds(it, workouts, log).map((id) => workouts.find((x) => x.id === id)?.name.toLowerCase()).filter(Boolean) as string[];
  if (names.includes(w) || it.title.trim().toLowerCase() === w) return true;
  if (names.length) return false;
  // a library workout is never an activity keyword's match ("SKI3 Mobility" isn't a ski day)
  if (workouts.some((x) => x.name.toLowerCase() === w)) return false;
  const k = PLAN_KEYWORDS.find((x) => it.title.toLowerCase().includes(x));
  return !!k && w.includes(k);
}

/** How far ahead a logged session can reach: you do the plan roughly in order, but a missed day shouldn't freeze it. */
export const PLAN_LOOKAHEAD = 3;

/**
 * The plan item a logged session is: the first not-done item that fits, among the next few. The not-done items it
 * passes over count as skipped, so a missed day doesn't leave the plan stuck on it.
 */
export function matchAhead(items: PlanItem[], done: Record<string, string>, whats: string[], workouts: Workout[], log: LogEntry[], fits: (it: PlanItem) => boolean = () => true) {
  const open = items.filter((i) => !done[i.key]).slice(0, PLAN_LOOKAHEAD);
  for (let i = 0; i < open.length; i++) {
    if (fits(open[i]) && whats.some((w) => itemMatches(open[i], w, workouts, log))) return { key: open[i].key, title: open[i].title, skipped: open.slice(0, i).map((x) => x.key) };
  }
  return null;
}

const DOW3 = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** The Monday on or before a date: plan and program weeks run Monday to Sunday. */
export const mondayOf = (iso: string) => addDays(iso, -((new Date(iso + "T12:00:00").getDay() + 6) % 7));

/** The dates a plan's sessions can come from. `end` is null when the plan has no fixed end. */
export type PlanWindow = { from: string; end: string | null };

/**
 * Which logged sessions can count toward a plan. A program week covers its own Monday-Sunday (so last week's
 * sessions never tick this week's items, however the days line up); a home plan the week it was saved in (the coach
 * often writes one midweek, listing the days already done); a travel plan the week before the save, since a trip
 * can start on any day.
 */
export function planWindow(plan: Pick<Plan, "kind" | "program_id" | "program_week">, saved: string, programs?: { id: string; start_date?: string | null }[]): PlanWindow {
  const p = plan.program_id && plan.program_week ? programs?.find((x) => x.id === plan.program_id) : undefined;
  if (p?.start_date && plan.program_week) {
    const anchor = mondayOf(p.start_date);
    const week = plan.program_week;
    return { from: week === 1 ? p.start_date : addDays(anchor, 7 * (week - 1)), end: addDays(anchor, 7 * week - 1) };
  }
  return { from: plan.kind === "home" ? mondayOf(saved) : addDays(saved, -6), end: null };
}

/**
 * Can a session on `date` be this plan item? A plan is often written partway through the week it covers (the coach
 * lists the days already done too), so an item labelled with a weekday ("Sat") takes a session from that weekday
 * since the start of the plan's window (by default the week before the save), and one labelled with a date
 * ("Sat 12/5") only that date. Items without a day ("Hotel", "Day 3") only take sessions from the day the plan was
 * saved on. Nothing past the window's end counts.
 */
export function dayFits(it: PlanItem, date: string, saved: string, win: PlanWindow = { from: addDays(saved, -6), end: null }) {
  if (date < win.from || (win.end && date > win.end)) return false;
  const label = it.day.trim().toLowerCase();
  const md = /(\d{1,2})\/(\d{1,2})/.exec(label);
  if (md) return Number(date.slice(5, 7)) === Number(md[1]) && Number(date.slice(8, 10)) === Number(md[2]);
  const dow = DOW3.indexOf(label.slice(0, 3));
  if (dow >= 0) return new Date(date + "T12:00:00").getDay() === dow;
  return date >= saved;
}

/**
 * Catch the plan up with what was logged since it was saved: sessions that weren't logged through "Done - log it"
 * (or that skipped past a missed day) tick their item now. Returns the new marks (date or "skipped"), or null.
 * Never undoes a good mark; a session already behind a ticked item (same day, same workout) isn't counted twice.
 * One exception: a program week's item ticked by a session from outside that week (an older version of this check
 * let last week's sessions through) is cleared, along with the skips, and the week is caught up again. Cleared
 * keys come back as null.
 */
export function planCatchUp(data: Pick<AppData, "plans" | "state" | "log" | "workouts"> & { programs?: { id: string; start_date?: string | null }[] }, today: string): Record<string, string | null> | null {
  const plan = activePlan(data);
  const since = plan?.updated_at?.slice(0, 10);
  if (!plan?.items.length || !since) return null;
  const win = planWindow(plan, since, data.programs);
  const done: Record<string, string> = { ...doneMap(data.state) };
  const cleared: Record<string, null> = {};
  if (win.end) {
    const outside = (d: string) => d !== "skipped" && (d < win.from || d > win.end!);
    if (plan.items.some((it) => done[it.key] && outside(done[it.key]))) {
      for (const it of plan.items) {
        const d = done[it.key];
        if (d && (d === "skipped" || outside(d))) { delete done[it.key]; cleared[it.key] = null; }
      }
    }
  }
  const used = new Set<string>();
  for (const it of plan.items) {
    const d = done[it.key];
    if (!d || d === "skipped") continue;
    const e = data.log.find((x) => !used.has(x.id) && x.date === d && itemMatches(it, x.what, data.workouts, data.log));
    if (e) used.add(e.id);
  }
  const adds: Record<string, string> = {};
  // a day marked skipped that turns out done after all (e.g. imported from the watch later): tick it, as long as the
  // session fits that day and came before the next item that was done
  plan.items.forEach((it, i) => {
    if (done[it.key] !== "skipped") return;
    const limit = plan.items.slice(i + 1).map((x) => done[x.key]).find((v) => v && v !== "skipped") ?? today;
    const e = data.log.find((x) => !used.has(x.id) && x.date <= limit && dayFits(it, x.date, since, win) && itemMatches(it, x.what, data.workouts, data.log));
    if (e) { used.add(e.id); done[it.key] = adds[it.key] = e.date; }
  });
  const logs = data.log
    .filter((e) => !used.has(e.id) && e.date >= win.from && e.date <= today && (e.kind === "workout" || e.kind === "tour" || e.kind === "rest"))
    .sort((a, b) => (a.date === b.date ? (a.created_at < b.created_at ? -1 : 1) : a.date < b.date ? -1 : 1));
  for (const e of logs) {
    const m = matchAhead(plan.items, done, [e.what], data.workouts, data.log, (it) => dayFits(it, e.date, since, win));
    if (!m) continue;
    for (const k of m.skipped) done[k] = adds[k] = "skipped";
    done[m.key] = adds[m.key] = e.date;
  }
  const out: Record<string, string | null> = { ...cleared, ...adds };
  return Object.keys(out).length ? out : null;
}
