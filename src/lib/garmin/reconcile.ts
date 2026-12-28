// Match watch activities to the log: link a session you logged (and bring the watch's time / HR / calories to it),
// log the ones you didn't, and keep the rest as watch-only. Pure: the writes are in components/WatchImport.tsx.
import type { Activity, LogEntry, Workout } from "../types";
import type { WatchActivity } from "./activityFit";

/** Watch activity profiles that are training, and what they become in the log. */
const PROFILES: Record<string, { kind: "workout" | "tour"; what: string }> = {
  "Backcountry Ski": { kind: "tour", what: "Tour" }, Ski: { kind: "workout", what: "Resort ski" }, MTB: { kind: "workout", what: "Bike" },
  Bike: { kind: "workout", what: "Bike" }, Run: { kind: "workout", what: "Run" }, "Trail Run": { kind: "workout", what: "Trail run" },
  Hike: { kind: "workout", what: "Hike" }, Walk: { kind: "workout", what: "Walk" }, "Open Water": { kind: "workout", what: "Swim" },
  "Pool Swim": { kind: "workout", what: "Swim" }, Cardio: { kind: "workout", what: "Cardio" }, Tennis: { kind: "workout", what: "Tennis" },
  "Stair Stepper": { kind: "workout", what: "Stairs" }, Floor_Climb: { kind: "workout", what: "Stairs" },
};
/** A word both a watch profile and a logged entry can share ("Run" on the watch, "Easy run 20-30 min" in the log). */
const ACTIVITY_WORDS = ["run", "hike", "bike", "swim", "walk", "ski", "stair", "tennis", "cardio"] as const;

export type ImportStep =
  | { act: WatchActivity; status: "already"; entryId: string | null; label: string }
  | { act: WatchActivity; status: "link"; entryId: string; label: string; patch?: { vert_ft: number } }
  | { act: WatchActivity; status: "new"; entry: NewLogEntry; label: string }
  | { act: WatchActivity; status: "watch-only"; label: string };
export type NewLogEntry = { date: string; kind: "workout" | "tour"; what: string; workout_id: string | null; notes: string; vert_ft: number | null };

const ft = (m: number) => Math.round(m * 3.28084);
const mph = (ms: number) => Math.round(ms * 2.23694);

/** "Garmin · 42 min · 2.5 mi · 1,200 ft up · avg HR 118" - the shape History already reads minutes and miles from. */
export function watchNotes(a: WatchActivity, what: string) {
  const bits = ["Garmin"];
  if (a.seconds) bits.push(`${Math.round(a.seconds / 60)} min`);
  if (a.meters && a.meters > 200) bits.push(`${(a.meters / 1609.34).toFixed(1)} mi`);
  if (what === "Resort ski") {
    if (a.runs) bits.push(`${a.runs} run${a.runs === 1 ? "" : "s"}`);
    if (a.descentM) bits.push(`${ft(a.descentM).toLocaleString("en-US")} ft down`);
    if (a.maxSpeed) bits.push(`top ${mph(a.maxSpeed)} mph`);
  }
  else if (a.ascentM && a.ascentM > 15) {
    bits.push(`${ft(a.ascentM).toLocaleString("en-US")} ft up`);
    if (what === "Tour" && a.descentM && a.descentM > 15) bits.push(`${ft(a.descentM).toLocaleString("en-US")} ft down`);
    if (what === "Tour" && a.maxSpeed) bits.push(`top ${mph(a.maxSpeed)} mph`);
  }
  if (a.avgHr) bits.push(`avg HR ${a.avgHr}`);
  return bits.join(" · ");
}

/** What a watch activity is in Cairn terms: a library workout (followed on the watch), a mapped activity, a gym session, or nothing. */
function classify(a: WatchActivity, workouts: Workout[], uid: string) {
  if (a.workout) {
    const name = a.workout.trim().toLowerCase();
    const fits = (w: Workout) => w.name.toLowerCase() === name || w.name.slice(0, 20).toLowerCase() === name; // watch names are cut to 20
    const w = workouts.find((x) => x.owner_id === uid && fits(x)) ?? workouts.find(fits);
    return { kind: "workout" as const, what: w?.name ?? a.workout.trim(), workout_id: w?.id ?? null };
  }
  const p = PROFILES[a.profile ?? ""];
  if (p) return { ...p, workout_id: null };
  if (a.profile === "Strength") return "gym" as const;
  return null;
}

/**
 * Plan an import. Each logged entry takes at most one watch activity; activities already imported and linked are
 * left alone (re-importing the same files is safe). Nothing here writes.
 */
export function reconcile(acts: WatchActivity[], data: { log: LogEntry[]; workouts: Workout[]; activities: Activity[]; uid: string }): ImportStep[] {
  const taken = new Set(data.activities.map((a) => a.log_entry_id).filter(Boolean) as string[]);
  const byExternal = new Map(data.activities.map((a) => [a.external_id, a]));
  const steps: ImportStep[] = [];
  for (const act of [...acts].sort((a, b) => ((a.startedAt ?? a.id) < (b.startedAt ?? b.id) ? -1 : 1))) {
    const prior = byExternal.get(act.id);
    const label = `${act.workout ?? act.profile ?? "Activity"}`;
    if (prior?.log_entry_id) { steps.push({ act, status: "already", entryId: prior.log_entry_id, label }); continue; }
    if (!act.date) { steps.push({ act, status: "watch-only", label }); continue; }
    const c = classify(act, data.workouts, data.uid);
    const sameDay = data.log.filter((e) => e.date === act.date && !taken.has(e.id) && (e.kind === "workout" || e.kind === "tour"));
    if (c === "gym") {
      // a plain "Strength" session: it's the workout you logged that day, if there is one nobody else claimed
      // first one with no activity word ("TRV1 Hotel Hip"); else a mixed one ("Run + rings circuit") as long as no
      // other watch activity that day is that run/bike/... (it would want that entry)
      const words = (x: LogEntry) => ACTIVITY_WORDS.filter((k) => x.what.toLowerCase().includes(k));
      const otherWords = new Set(acts.filter((o) => o !== act && o.date === act.date).map((o) => classify(o, data.workouts, data.uid))
        .flatMap((o) => (o && o !== "gym" ? ACTIVITY_WORDS.filter((k) => o.what.toLowerCase().includes(k)) : [])));
      const e = sameDay.find((x) => x.kind === "workout" && words(x).length === 0)
        ?? sameDay.find((x) => x.kind === "workout" && !words(x).some((k) => otherWords.has(k)));
      if (e) { taken.add(e.id); steps.push({ act, status: "link", entryId: e.id, label: e.what }); }
      else steps.push({ act, status: "watch-only", label: "Gym session" });
      continue;
    }
    if (!c) { steps.push({ act, status: "watch-only", label }); continue; }
    const word = ACTIVITY_WORDS.find((k) => c.what.toLowerCase().includes(k));
    const e = sameDay.find((x) =>
      c.kind === "tour" ? x.kind === "tour"
      : x.kind === "workout" && ((c.workout_id && x.workout_id === c.workout_id) || x.what.toLowerCase() === c.what.toLowerCase() || (!c.workout_id && !!word && x.what.toLowerCase().includes(word))));
    if (e) {
      taken.add(e.id);
      const patch = c.kind === "tour" && e.vert_ft == null && act.ascentM ? { vert_ft: ft(act.ascentM) } : undefined;
      steps.push({ act, status: "link", entryId: e.id, label: e.what, ...(patch ? { patch } : {}) });
      continue;
    }
    steps.push({ act, status: "new", label: c.what, entry: { date: act.date, kind: c.kind, what: c.what, workout_id: c.workout_id, notes: watchNotes(act, c.what), vert_ft: c.kind === "tour" && act.ascentM ? ft(act.ascentM) : null } });
  }
  return steps;
}

/**
 * "42 min · avg HR 118 · max 151 · 310 kcal" for a logged entry's watch activity. A resort ski day shows runs, vert
 * down and top speed instead of "ft up" (its ascent is mostly the lifts).
 */
export function watchSummary(a: Pick<Activity, "seconds" | "avg_hr" | "max_hr" | "calories" | "meters" | "ascent_m"> & Partial<Pick<Activity, "descent_m" | "runs" | "max_speed" | "sport" | "sub_sport" | "name">>) {
  const bits: string[] = [];
  const resort = a.runs != null || (a.sport === 13 && a.sub_sport !== 37 && !/backcountry|tour/i.test(a.name ?? ""));
  if (a.seconds) bits.push(`${Math.round(a.seconds / 60)} min`);
  if (a.meters && a.meters > 200) bits.push(`${(a.meters / 1609.34).toFixed(1)} mi`);
  if (resort) {
    if (a.runs) bits.push(`${a.runs} run${a.runs === 1 ? "" : "s"}`);
    if (a.descent_m && a.descent_m > 15) bits.push(`${ft(a.descent_m).toLocaleString("en-US")} ft down`);
    if (a.max_speed) bits.push(`top ${mph(a.max_speed)} mph`);
  } else {
    if (a.ascent_m && a.ascent_m > 15) bits.push(`${ft(a.ascent_m).toLocaleString("en-US")} ft up`);
    // a backcountry tour: the climb first, then the ski down
    if (a.sport === 13 || /ski/i.test(a.name ?? "")) {
      if (a.descent_m && a.descent_m > 15) bits.push(`${ft(a.descent_m).toLocaleString("en-US")} ft down`);
      if (a.max_speed) bits.push(`top ${mph(a.max_speed)} mph`);
    }
  }
  if (a.avg_hr) bits.push(`avg HR ${a.avg_hr}${a.max_hr ? ` (max ${a.max_hr})` : ""}`);
  if (a.calories) bits.push(`${a.calories} kcal`);
  return bits.join(" · ");
}
