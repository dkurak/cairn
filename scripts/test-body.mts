// Checks for the Body page numbers: npm run test:body
import assert from "node:assert/strict";
import { feelByDay, painRises } from "../src/lib/bodyTrends.ts";

const area: any = { id: "hip", name: "R hip", is_primary: true, active: true };
const chk = (date: string, pain: number) => ({ id: date, area_id: "hip", date, pain, note: "" });
const checks = [
  chk("2026-12-01", 1), chk("2026-12-02", 1), chk("2026-12-03", 2),
  chk("2026-12-04", 4), chk("2026-12-05", 5), // a rise that keeps climbing = one rise, peak 5 on the 5th
  chk("2026-12-06", 4), chk("2026-12-08", 3), chk("2026-12-09", 2),
  chk("2026-12-10", 2), chk("2026-12-11", 1), chk("2026-12-12", 3), // +2 = a rise, not yet down
];
const e = (date: string, kind: string, what: string, extra: any = {}) => ({ id: date + what, date, kind, what, workout_id: null, notes: "", feel: null, created_at: date + "T10:00:00Z", vert_ft: null, ...extra });
const log: any[] = [
  e("2026-12-03", "tour", "Tour", { vert_ft: 2400 }),
  e("2026-12-07", "workout", "Run"),
  e("2026-12-11", "tour", "Tour", { vert_ft: 1800, feel: "Rough" }),
];
const checkins: any[] = [{ date: "2026-12-03", feel: "Good", fatigue: 6 }, { date: "2026-12-08", feel: "Great", fatigue: 2 }, { date: "2026-12-11", feel: null, fatigue: 3 }];
const data: any = { checks, checkins, log, workouts: [], activities: [] };

const s = painRises(area, data, "2026-12-01", "2026-12-12");
assert.equal(s.rises.length, 2);
const [a, b] = s.rises;
assert.equal(a.date, "2026-12-04"); assert.equal(a.from, 2); assert.equal(a.peak, 5); assert.equal(a.peakDate, "2026-12-05");
assert.equal(a.down1, 1); // 4 on the 6th
assert.equal(a.down2, 3); // 3 on the 8th
assert.equal(a.lead.length, 1); assert.equal(a.lead[0].group, "tour");
assert.equal(a.fatigue, 6);
assert.equal(b.date, "2026-12-12"); assert.equal(b.down1, null);
assert.equal(s.stillUp, 1);
assert.equal(s.avgDown1, 1); assert.equal(s.avgDown2, 3);
assert.equal(s.bigTour, 2400);
const tour = s.before.find((x) => x.key === "tour")!;
assert.equal(tour.inRises, 2); assert.equal(tour.risePct, 100);
assert.ok(tour.basePct < 100);
// a range that leaves the rises out
assert.equal(painRises(area, data, "2026-12-06", "2026-12-11").rises.length, 0);
// a long gap isn't a rise
assert.equal(painRises(area, { ...data, checks: [chk("2026-12-01", 1), chk("2026-12-09", 5)] }, "2026-12-01", "2026-12-12").rises.length, 0);

// feel: the check-in wins, else the session's
const f = feelByDay(checkins, log);
assert.equal(f.get("2026-12-03"), "Good");
assert.equal(f.get("2026-12-11"), "Rough");
assert.equal(f.get("2026-12-08"), "Great");
assert.equal(f.has("2026-12-07"), false);
console.log("body ok");
