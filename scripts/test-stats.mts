// Checks for History range math: npm run test:stats
import assert from "node:assert/strict";
import { activityTotals, groupOf, orderGroups, TILE_SETS, trendOf, windowFor, type Sess } from "../src/lib/stats.ts";
import { addDays, nextTourTarget } from "../src/lib/rules.ts";

let n = 0;
const test = (name: string, fn: () => void) => { fn(); n++; console.log("ok -", name); };
const today = "2026-11-29";

test("under a year of history: Year averages over the weeks you have, same as Max", () => {
  const first = addDays(today, -40); // ~6 weeks of history
  const max = windowFor("max", today, first), year = windowFor("52w", today, first), quarter = windowFor("13w", today, first);
  assert.equal(max.spanWeeks, 6);
  assert.deepEqual([year.start, year.spanWeeks, year.clamped], [first, 6, true]);
  assert.equal(quarter.spanWeeks, 6);
  assert.equal(year.weeks, 52); // "vs the weeks before" still compares like for like
});
test("4 weeks inside a longer history stays 4 weeks", () => {
  const w = windowFor("4w", today, addDays(today, -40));
  assert.deepEqual([w.spanWeeks, w.clamped], [4, false]);
});
test("a full year of history: Year is 52 weeks", () => {
  const w = windowFor("52w", today, addDays(today, -800));
  assert.deepEqual([w.spanWeeks, w.clamped], [52, false]);
});
test("tracking started this week: at least 1 week (no divide by zero)", () => {
  assert.equal(windowFor("52w", today, today).spanWeeks, 1);
  assert.equal(windowFor("max", today, null).spanWeeks, 1);
});
test("ski stats: tours keep the climb, resort days count runs and vert down", () => {
  const e = (id: string, kind: "tour" | "workout", what: string, vert: number | null, notes = "") => ({ id, date: today, kind, what, vert_ft: vert, notes, workout_id: null } as any);
  const sess: Sess[] = [
    { id: "t1", date: today, what: "Tour", group: "tour", vert: 2000, miles: 0, fromWatch: true, entry: e("t1", "tour", "Tour", 2000) },
    { id: "t2", date: today, what: "Tour", group: "tour", vert: 1000, miles: 0, fromWatch: false, entry: e("t2", "tour", "Tour", 1000, "90 min") },
    { id: "r1", date: today, what: "Resort ski", group: "resort", vert: 0, miles: 0, fromWatch: true, entry: e("r1", "workout", "Resort ski", null) },
  ];
  const acts: any[] = [
    { log_entry_id: "t1", seconds: 7200, meters: 8046.7, ascent_m: 600, descent_m: 610, max_speed: 13.4, runs: null },
    { log_entry_id: "r1", seconds: 3480, meters: 18186, ascent_m: 1987, descent_m: 1950, max_speed: 19.1, runs: 14 },
  ];
  const tour = activityTotals("tour", sess, acts);
  assert.deepEqual([tour.sessions, tour.upFt, tour.biggestUpFt, tour.minutes, tour.timedSessions, tour.downFt, tour.topMph, Math.round(tour.miles)], [2, 3000, 2000, 210, 2, 2001, 30, 5]);
  const cells = TILE_SETS.tour!.cells(tour);
  assert.deepEqual(cells.find((c) => c.label === "Vert up"), { label: "Vert up", value: "3,000 ft", sub: "avg 1,500 ft" });
  const resort = activityTotals("resort", sess, acts);
  assert.deepEqual([resort.sessions, resort.runs, resort.downFt, resort.topMph, resort.upFt], [1, 14, 6398, 43, 6519]);
  assert.equal(TILE_SETS.resort!.cells(resort).find((c) => c.label === "Runs")!.value, "14");
});
test("activity groups sit by family, most frequent first inside ski and on-foot, other last", () => {
  assert.deepEqual(orderGroups({}), ["gym", "resort", "tour", "run", "hike", "bike", "swim", "other"]);
  assert.deepEqual(orderGroups({ other: 50, tour: 9, resort: 3, hike: 8, run: 2, bike: 40 }), ["gym", "tour", "resort", "hike", "run", "bike", "swim", "other"]);
});
test("trend: recent half vs earlier half of finished buckets, current one left out", () => {
  assert.equal(trendOf([1, 2, 3]), null);
  assert.deepEqual(trendOf([2, 2, 4, 4, 0]), { pct: 100, dir: "up" });
  assert.deepEqual(trendOf([4, 4, 2, 2, 9]), { pct: -50, dir: "down" });
  assert.deepEqual(trendOf([3, 3, 3, 3, 3, 1]), { pct: 0, dir: "flat" });
});
test("next tour target follows the green-light rules", () => {
  const t = (date: string, vert: number, during: number | null, am: number | null) => ({ id: date, date, kind: "tour", what: "Tour", vert_ft: vert, pain_during: during, pain_next_am: am } as any);
  assert.deepEqual(nextTourTarget([]), { lo: 1000, hi: 1500, tone: "good" });
  assert.deepEqual(nextTourTarget([t("2026-12-01", 2000, 1, 0)]), { lo: 2400, hi: 2500, tone: "good" });
  assert.deepEqual(nextTourTarget([t("2026-12-01", 2000, 1, 2)]), { lo: 2000, hi: 2000, tone: "warn" });
  assert.deepEqual(nextTourTarget([t("2026-12-01", 2000, 5, 0)]), { lo: 1000, hi: 1500, tone: "bad" });
  assert.equal(nextTourTarget([t("2026-12-01", 2000, 1, null)]), null);
});
test("free-text sessions land in the right group: strength and cardio are gym, touring is backcountry", () => {
  const g = (what: string) => groupOf({ kind: "workout", what, workout_id: null }, []);
  assert.deepEqual(["Heavy Shoulders Legs", "CICI 1 Full Body", "Cardio", "Touring - Recovery", "Stair stepper"].map(g), ["gym", "gym", "gym", "gym", "gym"]);
  assert.deepEqual(["Touring", "Tour", "Backcountry ski", "Resort ski", "Trail run", "Crunches", "Tennis", "Arrowhead"].map(g), ["tour", "tour", "tour", "resort", "run", "other", "other", "other"]);
});
console.log(`${n} passed`);
