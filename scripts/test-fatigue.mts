// Checks for fatigue: npm run test:fatigue
import assert from "node:assert/strict";
import { fatigueArea, fatigueLine, fatigueOn, fatigueSeries, tiredRun } from "../src/lib/fatigue.ts";
import { optFatigue, optFeel } from "../src/lib/optimistic.ts";

// the week described: work trip ~7 (Dec 1-4), wiped 7-9 over the weekend, fresh today
const checkins: any[] = [
  { date: "2026-12-01", feel: "Rough", fatigue: 7 }, { date: "2026-12-02", feel: null, fatigue: 7 }, { date: "2026-12-03", feel: null, fatigue: 7 },
  { date: "2026-12-04", feel: null, fatigue: 7 }, { date: "2026-12-05", feel: null, fatigue: 8 }, { date: "2026-12-06", feel: "Rough", fatigue: 9 },
  { date: "2026-12-07", feel: "Great", fatigue: 2 }, { date: "2026-11-30", feel: "Good" },
];
const s = fatigueSeries(checkins);
assert.equal(s.length, 7);
assert.equal(s[0].date, "2026-12-07"); // newest first
assert.equal(fatigueOn(checkins, "2026-12-06"), 9);
assert.equal(fatigueOn(checkins, "2026-11-30"), null); // a feel-only day has no fatigue

// tired runs: today is fresh, so the run is over; yesterday back it was 6 days
assert.equal(tiredRun(s), 0);
assert.equal(tiredRun(s.slice(1)), 6);
// a gap ends a run
assert.equal(tiredRun([{ date: "2026-12-06", fatigue: 8 }, { date: "2026-12-04", fatigue: 8 }]), 1);

// the coach's line
const line = fatigueLine(checkins, "2026-12-07");
assert.match(line, /12-07: 2, 12-06: 9, 12-05: 8/);
assert.match(line, /Average 6\.7/);
assert.doesNotMatch(line, /in a row/); // the run ended today
assert.match(fatigueLine(checkins.filter((c) => c.date !== "2026-12-07"), "2026-12-06"), /6 tired days \(5\+\) in a row/);
assert.equal(fatigueLine([], "2026-12-07"), "");

// a pain area that's really fatigue
assert.equal(fatigueArea([{ name: "Right hip flexor" }, { name: "Fatigue" }] as any)?.name, "Fatigue");
assert.equal(fatigueArea([{ name: "Low back" }] as any), undefined);

// instant taps keep the other half of the day's check-in
const d: any = { checkins: [{ date: "2026-12-07", feel: "Great" }] };
assert.deepEqual(optFatigue("2026-12-07", 2)(d).checkins, [{ date: "2026-12-07", feel: "Great", fatigue: 2 }]);
assert.deepEqual(optFeel("2026-12-07", "OK")({ checkins: [{ date: "2026-12-07", feel: null, fatigue: 2 }] } as any).checkins, [{ date: "2026-12-07", feel: "OK", fatigue: 2 }]);

console.log("fatigue: all good");
