// The program dashboard: where you stand against the goal (traffic-light gauges) and the whole plan as phase tiles,
// each with its weeks as a Monday-Sunday grid (what's planned, what got done). Pure rules; the screen is ProgramDashboard.
import type { ActivityKind, AppData, PlanItem, Program } from "./types";
import { addDays } from "./rules";
import { areaFlares } from "./flares";
import { daysBetween } from "./format";
import { effectivePhases, evaluateCriteria, mondayOf, programPosition, weekRange } from "./programs";
import { countable, itemsInWeek, matchWeek, programHealth, storedWeek, weekPlan, weekStatus, type Tone, type WeekSource, type WeekState } from "./programWeeks";

export type CellState = "done" | "missed" | "today" | "upcoming" | "rest" | "off";
export type Cell = { goal?: boolean; date: string | null; short: string; title: string; kind: PlanItem["kind"] | "none"; state: CellState; icon?: ActivityKind };
export type WeekRow = { week: number; start: string | null; end: string | null; source: WeekSource; cells: Cell[]; logged: number; planned: number; state: WeekState | null; isNow: boolean };
export type PhaseTile = {
  index: number; name: string; focus: string; outcome?: string; startWeek: number; endWeek: number;
  startDate: string | null; endDate: string | null; status: "done" | "now" | "next" | "later"; weeks: WeekRow[]; logged: number; planned: number;
};
export type Gauge = { key: string; label: string; value: string; detail: string; tone: Tone | "none" };

const DOW = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** "SKI1 Hip Strength + EZ1 Upper Core" -> "SKI1+EZ1"; "Tour ~1,500 ft" -> "Tour"; "Optional easy resort half day" -> "Resort". */
export function shortTitle(it: PlanItem, workoutName?: (id: string) => string | undefined): string {
  const names = it.workout_ids.map((id) => workoutName?.(id)).filter((n): n is string => !!n);
  const base = names.length ? names : it.title.split(/\s\+\s/);
  return base.map((t) => {
    const l = t.toLowerCase();
    if (/\btour\b/.test(l)) return "Tour";
    if (/resort/.test(l)) return "Resort";
    if (/\b(run|jog)\b/.test(l)) return "Run";
    if (/\bbike|cycl/.test(l)) return "Bike";
    if (/\bhike\b/.test(l)) return "Hike";
    if (/^rest/.test(l)) return "Rest";
    return t.split(" ")[0];
  }).join("+");
}

/** The grid icon for a plan day: tours, resort ski days, rest days and library workouts. Runs, bikes and the like get none. */
export function iconFor(it: PlanItem, short: string): ActivityKind | undefined {
  if (it.kind === "tour") return "tour";
  if (/resort/i.test(short) || /resort/i.test(it.title)) return "resort";
  if (it.kind === "rest") return "rest";
  return it.workout_ids.length ? "workout" : undefined;
}

/** The seven days of a program week with what's planned on each and how it went. */
function weekRow(data: AppData, p: Program, week: number, today: string): WeekRow {
  const range = weekRange(p, week);
  const wp = weekPlan(data, p, week, today);
  const items = itemsInWeek(wp.items, range); // a short first week only holds its own plan days
  const monday = range ? mondayOf(range.start) : null;
  const dates: (string | null)[] = Array.from({ length: 7 }, (_, i) => (monday ? addDays(monday, i) : null));
  const inRange = (d: string | null) => !range || !d || (d >= range.start && d <= range.end);
  const entries = range ? data.log.filter((e) => e.date >= range.start && e.date <= (range.end < today ? range.end : today)) : [];
  const { keys, bonus } = matchWeek(items, entries, data.workouts);
  const byDow = new Map<number, PlanItem>();
  items.forEach((it, i) => {
    const d = DOW.indexOf(it.day.trim().slice(0, 3).toLowerCase());
    const slot = d >= 0 ? (d + 6) % 7 : i; // Monday-first column
    if (!byDow.has(slot)) byDow.set(slot, it);
  });
  const nameOf = (id: string) => data.workouts.find((w) => w.id === id)?.name;
  let logged = 0, planned = 0;
  const cells: Cell[] = dates.map((date, col) => {
    if (!inRange(date)) return { date, short: "", title: "", kind: "none", state: "off" };
    const it = byDow.get(col);
    if (!it && date && date === p.target_date) return { date, short: "★ Goal", title: p.title, kind: "tour", state: date < today ? "done" : date === today ? "today" : "upcoming", goal: true };
    if (!it) return { date, short: "", title: "", kind: "none", state: "off" };
    const short = shortTitle(it, nameOf);
    const base = { date, short, title: it.title, kind: it.kind, icon: iconFor(it, short) };
    if (it.kind === "rest") {
      if (!bonus.has(it.key)) return { ...base, state: "rest" };
      planned++; logged++; // did the optional activity: it counts
      return { ...base, state: "done" };
    }
    const count = countable(it);
    const done = keys.has(it.key);
    if (count) { planned++; if (done) logged++; }
    if (!date) return { ...base, state: "upcoming" };
    if (date === today) return { ...base, state: done ? "done" : "today" };
    if (date < today) return { ...base, state: done ? "done" : count ? "missed" : "rest" };
    return { ...base, state: "upcoming" };
  });
  const st = range && items.length ? weekStatus({ program: p, week, items, log: data.log, workouts: data.workouts, today }) : null;
  return { week, start: range?.start ?? null, end: range?.end ?? null, source: wp.source, cells, logged, planned, state: st?.state ?? null, isNow: p.status === "active" && week === programPosition(p, today).week };
}

export function phaseTiles(data: AppData, p: Program, today: string): PhaseTile[] {
  const phases = effectivePhases(p);
  const pos = programPosition(p, today);
  const active = p.status === "active";
  let wk = 1;
  return phases.map((ph, index) => {
    const startWeek = wk, endWeek = wk + ph.weeks - 1;
    wk = endWeek + 1;
    const weeks = Array.from({ length: ph.weeks }, (_, i) => weekRow(data, p, startWeek + i, today));
    const r1 = weekRange(p, startWeek), r2 = weekRange(p, endWeek);
    const status: PhaseTile["status"] = !active ? "later" : index < pos.phaseIndex ? "done" : index === pos.phaseIndex ? "now" : index === pos.phaseIndex + 1 ? "next" : "later";
    const started = weeks.filter((w) => w.start && w.start <= today);
    return {
      index, name: ph.name, focus: ph.focus, outcome: ph.outcome, startWeek, endWeek, startDate: r1?.start ?? null, endDate: r2?.end ?? null, status, weeks,
      logged: started.reduce((a, w) => a + w.logged, 0), planned: started.reduce((a, w) => a + w.planned, 0),
    };
  });
}

/** Traffic lights: consistency, the main area's pain, how much is planned, and (for milestones) the checks. */
export function programGauges(data: AppData, p: Program, today: string): Gauge[] {
  const out: Gauge[] = [];
  const pos = programPosition(p, today);
  // consistency: finished weeks against their plan, this week against what should be done by now
  let logged = 0, expected = 0;
  for (let w = 1; w <= pos.week; w++) {
    const wp = weekPlan(data, p, w, today);
    const st = weekStatus({ program: p, week: w, items: wp.items, log: data.log, workouts: data.workouts, today });
    if (!st || st.state === "upcoming") continue;
    logged += st.logged;
    expected += w < pos.week ? st.planned : st.expected;
  }
  if (expected > 0) {
    const pct = Math.round((Math.min(logged, expected) / expected) * 100);
    out.push({ key: "consistency", label: "Consistency", value: `${pct}%`, detail: `${logged} of ${expected} planned sessions`, tone: pct >= 80 ? "good" : pct >= 55 ? "warn" : "bad" });
  } else out.push({ key: "consistency", label: "Consistency", value: "-", detail: "No finished days to judge yet", tone: "none" });
  // pain: the main area
  const fl = areaFlares(data, today).find((a) => a.isPrimary) ?? areaFlares(data, today)[0];
  if (fl) {
    const hot = data.log.filter((e) => (e.kind === "workout" || e.kind === "tour") && p.start_date && e.date >= p.start_date && (e.pain_during ?? 0) > 3).length;
    const tone: Tone | "none" = fl.flaring ? "bad" : (fl.calmDays ?? 99) < 7 || hot > 0 ? "warn" : "good";
    out.push({
      key: "pain", label: fl.area.name,
      value: fl.flaring ? `Flaring${fl.latest ? ` ${fl.latest.pain}/10` : ""}` : fl.calmDays == null ? "Calm" : `Calm ${fl.calmDays}d`,
      detail: hot ? `${hot} session${hot === 1 ? "" : "s"} over 3/10 in this program` : "Pain 3/10 or less in every session", tone,
    });
  }
  // planned ahead
  if (data.weekPlansReady && pos.totalWeeks) {
    const remaining = Array.from({ length: Math.max(0, pos.totalWeeks - pos.week) }, (_, i) => pos.week + 1 + i);
    if (remaining.length) {
      const n = remaining.filter((w) => (storedWeek(data, p.id, w)?.items?.length ?? 0) > 0).length;
      out.push({ key: "ahead", label: "Planned ahead", value: `${n} of ${remaining.length}`, detail: "weeks still to come", tone: n === remaining.length ? "good" : n > 0 ? "warn" : "bad" });
    }
  }
  if (p.kind === "milestone") {
    const crit = evaluateCriteria(p, data);
    if (crit?.total) out.push({ key: "checks", label: "Done-when checks", value: `${crit.met} of ${crit.total}`, detail: "met", tone: crit.allMet ? "good" : crit.met > 0 ? "warn" : "none" });
  }
  if (p.target_date) {
    const d = daysBetween(today, p.target_date);
    out.push({ key: "time", label: p.kind === "event" ? "Goal day" : "Target", value: d > 0 ? `${d} days` : d === 0 ? "Today" : "Passed", detail: pos.totalWeeks ? `week ${Math.min(pos.week, pos.totalWeeks)} of ${pos.totalWeeks}` : "", tone: "none" });
  }
  return out;
}

export const overallHealth = (data: AppData, p: Program, today: string) => (data.weekPlansReady ? programHealth(data, p, today) : null);
