import type { LogEntry, PlanItem, Workout } from "./types";
import { addDays, itemMatches, mondayOf } from "./rules";

/**
 * A week's plan follows what was actually done. When the coach restates or changes the current week, the days that
 * are already past show the sessions that were logged on them, never the item the old plan had there: if Thursday's
 * plan said Rest and they toured, Thursday is the tour.
 */

const DOW = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const LABEL = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The weekday (0 = Sun) an item's day label names ("Thu", "Thursday", "Thu 12/17"), or -1. */
export const labelDow = (day: string) => DOW.indexOf(day.trim().toLowerCase().slice(0, 3));
const dowOf = (iso: string) => new Date(iso + "T12:00:00").getDay();
/** Monday-first position, so Sunday sorts last. */
const pos = (dow: number) => (dow + 6) % 7;
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

const SESSION = new Set(["workout", "tour", "rest"]);

/** Sessions logged each day of this week (Monday-Sunday) up to today, oldest first. */
export function weekSessions(log: LogEntry[], today: string): { date: string; entries: LogEntry[] }[] {
  const out: { date: string; entries: LogEntry[] }[] = [];
  for (let d = mondayOf(today); d <= today; d = addDays(d, 1)) {
    const entries = log.filter((e) => e.date === d && SESSION.has(e.kind)).sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
    out.push({ date: d, entries });
  }
  return out;
}

const pain = (e: LogEntry) => [e.pain_during != null ? `pain ${e.pain_during} during` : "", e.pain_next_am != null ? `${e.pain_next_am} next morning` : ""].filter(Boolean).join(", ");

/** One plan item for what was logged on a day: its workouts, a tour if there was one, Rest if that's all it was. */
export function itemFromSessions(date: string, entries: LogEntry[], workouts: Workout[]): PlanItem {
  const ids: string[] = [];
  for (const e of entries) {
    if (e.kind !== "workout") continue;
    const id = e.workout_id && workouts.some((w) => w.id === e.workout_id) ? e.workout_id : workouts.find((w) => w.name === e.what)?.id;
    if (id && !ids.includes(id)) ids.push(id);
  }
  const tour = entries.find((e) => e.kind === "tour");
  const kind: PlanItem["kind"] = tour ? "tour" : entries.every((e) => e.kind === "rest") ? "rest" : "workout";
  const titles = entries.map((e) => (e.kind === "tour" ? `Tour${e.vert_ft ? ` ${e.vert_ft.toLocaleString("en-US")} ft` : ""}` : e.what));
  const title = [...new Set(titles)].join(" + ");
  const notes = entries.map(pain).filter(Boolean);
  return { key: "", day: LABEL[dowOf(date)], title: title.slice(0, 80), workout_ids: ids, kind, note: `Done ${md(date)}${notes.length ? ` - ${notes.join("; ")}` : ""}` };
}

/**
 * Make a proposed plan for the current week say what was actually done. For each day from Monday up to today that
 * has sessions logged, the proposal's items for that weekday are swapped for one item made from those sessions,
 * unless they already cover every session that day (the coach got it right, so its wording stays). On today, items
 * for things not logged yet stay as well. Days with nothing logged keep what the proposal says. Only applies when
 * the items are labelled by weekday, and only from `from` (the plan's window: a program's week 1 starts on its start
 * day). Returns the new items and the weekdays that changed.
 */
export function restateDoneDays(items: PlanItem[], log: LogEntry[], workouts: Workout[], today: string, from = mondayOf(today)): { items: PlanItem[]; changed: string[] } {
  if (!items.length || !items.every((it) => labelDow(it.day) >= 0)) return { items, changed: [] };
  let out = [...items];
  const changed: string[] = [];
  for (const { date, entries } of weekSessions(log, today)) {
    if (!entries.length || date < from) continue;
    const dow = dowOf(date);
    const there = out.filter((it) => labelDow(it.day) === dow);
    const names = (e: LogEntry) => (it: PlanItem) => itemMatches(it, e.what, workouts, log) || it.title.toLowerCase().includes(e.what.toLowerCase());
    const covered = entries.every((e) => there.some(names(e)));
    if (covered) continue;
    const done = itemFromSessions(date, entries, workouts);
    // today: keep what's still to come (anything that isn't one of the logged sessions)
    const keep = date === today ? there.filter((it) => !entries.some((e) => itemMatches(it, e.what, workouts, log))) : [];
    const firstAt = out.findIndex((it) => labelDow(it.day) === dow);
    out = out.filter((it) => labelDow(it.day) !== dow || keep.includes(it));
    // in place of that day's first item, or before the first later day
    let at = firstAt >= 0 ? Math.min(firstAt, out.length) : out.findIndex((it) => pos(labelDow(it.day)) > pos(dow));
    if (at < 0) at = out.length;
    out.splice(at, 0, done);
    changed.push(LABEL[dow]);
  }
  return { items: out.map((it, i) => ({ ...it, key: `p${i + 1}` })), changed };
}

/** For the coach: what was logged each day this week and which plan item it ticked. */
export function weekSoFarLine(log: LogEntry[], today: string, plan: { items: PlanItem[] } | undefined, done: Record<string, string>): string {
  const days = weekSessions(log, today).map(({ date, entries }) => {
    const ticked = (plan?.items ?? []).filter((it) => done[it.key] === date).map((it) => `${it.key} ${it.day} ${it.title}`);
    const what = entries.length ? entries.map((e) => `${e.what}${e.kind === "tour" && e.vert_ft ? ` ${e.vert_ft} ft` : ""}${e.pain_during != null ? ` (pain ${e.pain_during})` : ""}`).join(" + ") : "nothing logged";
    return `${LABEL[dowOf(date)]} ${md(date)}${date === today ? " (today)" : ""}: ${what}${ticked.length ? ` - ticked ${ticked.join(", ")}` : ""}`;
  });
  const skipped = (plan?.items ?? []).filter((it) => done[it.key] === "skipped").map((it) => `${it.key} ${it.day} ${it.title}`);
  return `${days.join("; ")}${skipped.length ? `. Skipped: ${skipped.join(", ")}` : ""}`;
}
