// Checks for History range math: npm run test:stats
import assert from "node:assert/strict";
import { windowFor } from "../src/lib/stats.ts";
import { addDays } from "../src/lib/rules.ts";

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
console.log(`${n} passed`);
