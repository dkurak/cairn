// Checks for the Year in review numbers: npm run test:review
import assert from "node:assert/strict";
import { featuredYear, periodOf, periodReview, reviewYears } from "../src/lib/periodReview.ts";
import { addDays } from "../src/lib/rules.ts";

let n = 0;
const test = (name: string, fn: () => void) => { fn(); n++; console.log("ok -", name); };
const e = (date: string, what: string, extra: any = {}) => ({ id: date + what, date, kind: "workout", what, workout_id: null, notes: "", feel: null, pain_during: null, pain_next_am: null, vert_ft: null, created_at: date + "T10:00:00Z", ...extra });
const workouts: any[] = [{ id: "w1", name: "SKI1" }, { id: "w2", name: "EZ1" }];
const log: any[] = [];
// Feb 2 (Mon) - Feb 15: every day (14 days in a row), 3 SKI1 days in a week
for (let i = 0; i < 14; i++) log.push(e(addDays("2026-02-02", i), i % 2 ? "EZ1" : "SKI1", { workout_id: i % 2 ? "w2" : "w1", pain_during: i === 3 ? 5 : 1 }));
// Mar-Jun: Mondays, Wednesdays and Fridays (steady weeks)
for (let d = "2026-03-02"; d <= "2026-06-28"; d = addDays(d, 7)) for (const k of [0, 2, 4]) log.push(e(addDays(d, k), "Run", { notes: "30 min" }));
// a July gap, then tours in December
log.push(e("2026-12-05", "Tour", { kind: "tour", vert_ft: 2500, pain_during: 2, pain_next_am: 0 }));
log.push(e("2026-12-12", "Tour", { kind: "tour", vert_ft: 3100, pain_during: 3, pain_next_am: 1 }));
log.push(e("2026-12-12", "Resort ski"), e("2026-12-12", "Hike"));
const areas: any[] = [{ id: "hip", name: "R hip", is_primary: true, active: true }];
const checks: any[] = [{ id: "c1", area_id: "hip", date: "2026-02-01", pain: 1, note: "" }, { id: "c2", area_id: "hip", date: "2026-08-01", pain: 5, note: "" }];
const data: any = { log, workouts, areas, checks, checkins: [], activities: [] };
const today = "2027-01-01";

test("years are parsed, junk isn't", () => {
  assert.deepEqual(periodOf("2026"), { key: "2026", kind: "year", label: "2026", start: "2026-01-01", end: "2026-12-31" });
  assert.equal(periodOf("abc"), null);
  assert.equal(periodOf("26"), null);
});
test("Jan 1: last year is featured as finished", () => {
  assert.deepEqual(reviewYears(data, today), ["2026"]);
  assert.deepEqual(featuredYear(data, today), { year: "2026", finished: true });
  assert.deepEqual(featuredYear(data, "2026-06-01"), { year: "2026", finished: false });
});
const r = periodReview(data, periodOf("2026")!, today)!;
test("counts start at the first tracked day", () => {
  assert.equal(r.from, "2026-02-01");
  assert.equal(r.to, "2026-12-31");
  assert.equal(r.finished, true);
  assert.equal(r.sessions, 14 + 17 * 3 + 4);
});
test("longest day streak, week streak and steady stretch", () => {
  assert.deepEqual(r.dayStreak, { length: 14, start: "2026-02-02", end: "2026-02-15" });
  assert.equal(r.weekStreak?.length, 17); // Mar 2 - Jun 22; the 2 Feb weeks are their own run (Feb 16 and 23 are blank)
  assert.equal(r.steadyStretch?.length, 17);
  assert.equal(r.steadyStretch?.start, "2026-03-02");
});
test("best week, best month, quietest month, longest break", () => {
  assert.equal(r.bestWeek?.activeDays, 7);
  assert.equal(r.bestMonth?.start, "2026-02-01");
  assert.equal(r.quietMonth?.sessions, 0);
  assert.ok((r.longestBreak?.length ?? 0) > 100); // July to December
});
test("tours, busiest day, favourites, time", () => {
  assert.deepEqual([r.tours.count, r.tours.vert, r.tours.biggest?.vert, r.tours.cleanMornings, r.tours.withNextAm], [2, 5600, 3100, 1, 2]);
  assert.equal(r.busiestDay?.n, 3);
  assert.deepEqual(r.favorites.map((f) => f.what), ["SKI1", "EZ1"]);
  assert.equal(r.minutes, 17 * 3 * 30);
});
test("pain: green share and flare-ups", () => {
  assert.equal(r.pain.painted, 16);
  assert.equal(r.pain.green, 15);
  assert.equal(r.pain.flares, 2); // the 5/10 session in Feb and the Aug check
  assert.deepEqual(r.pain.calmRun, { length: 176, start: "2026-02-06", end: "2026-07-31" }); // between the two flare days
});
test("a year in progress ends today", () => {
  const p = periodReview(data, periodOf("2026")!, "2026-06-10")!;
  assert.equal(p.to, "2026-06-10");
  assert.equal(p.finished, false);
  assert.equal(periodReview(data, periodOf("2025")!, today), null);
});
console.log(`${n} checks passed`);
