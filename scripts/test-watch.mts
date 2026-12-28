// Checks for importing watch activities: npm run test:watch
// scripts/fixtures/2026-11-28-08-38-14.fit is synthetic (made with fit-tool): a 42-minute strength session that followed "TRV2 Rings".
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readActivityFit, type WatchActivity } from "../src/lib/garmin/activityFit.ts";
import { reconcile, watchSummary } from "../src/lib/garmin/reconcile.ts";
import { planCatchUp, upNext } from "../src/lib/rules.ts";

let n = 0;
const test = (name: string, fn: () => void) => { fn(); n++; console.log("ok -", name); };

test("reads an activity file: totals, local day and the workout followed", () => {
  const [a] = readActivityFit(new Uint8Array(readFileSync("scripts/fixtures/2026-11-28-08-38-14.fit")), "2026-11-28-08-38-14.fit");
  assert.deepEqual([a.id, a.date, a.profile, a.workout, a.seconds, a.avgHr, a.maxHr, a.calories], ["2026-11-28-08-38-14", "2026-11-28", "Strength", "TRV2 Rings", 2520, 118, 151, 310]);
  assert.throws(() => readActivityFit(new Uint8Array(20), "x.fit"));
});

// a tiny resort ski file: one session, then 3 run splits and 2 lift splits, the way newer watches write them
function skiFit(withSplits: boolean) {
  const out: number[] = [];
  const u16 = (v: number) => [v & 0xff, v >> 8], u32 = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24];
  // session: 5 sport, 6 sub_sport, 8 timer, 22 ascent, 23 descent, 15 max_speed
  out.push(0x40, 0, 0, ...u16(18), 6, 5, 1, 0x00, 6, 1, 0x00, 8, 4, 0x86, 22, 2, 0x84, 23, 2, 0x84, 15, 2, 0x84);
  out.push(0x00, 13, 38, ...u32(3480 * 1000), ...u16(1987), ...u16(1950), ...u16(withSplits ? 0xffff : 18000));
  if (withSplits) {
    out.push(0x41, 0, 0, ...u16(312), 3, 0, 1, 0x00, 14, 2, 0x84, 25, 4, 0x86);
    for (const [type, down, speed] of [[29, 640, 17000], [28, 0, 5000], [29, 660, 19100], [28, 0, 5000], [29, 650, 16000]]) out.push(0x01, type, ...u16(down), ...u32(speed));
  }
  const body = new Uint8Array(out), head = new Uint8Array(14);
  const v = new DataView(head.buffer); v.setUint8(0, 14); v.setUint32(4, body.length, true); head.set([...".FIT"].map((c) => c.charCodeAt(0)), 8);
  return new Uint8Array([...head, ...body, 0, 0]);
}
test("resort ski: runs, descent and top speed", () => {
  const [a] = readActivityFit(skiFit(true), "2026-12-13-09-00-00.fit");
  assert.deepEqual([a.runs, a.descentM, a.ascentM, Math.round(a.maxSpeed! * 10) / 10], [3, 1950, 1987, 19.1]);
  const [b] = readActivityFit(skiFit(false), "2026-12-13-09-00-00.fit");
  assert.deepEqual([b.runs, b.maxSpeed], [null, 18]);
  assert.equal(watchSummary({ seconds: 3480, avg_hr: 90, max_hr: 123, calories: 221, meters: 18186, ascent_m: 1987, descent_m: 1950, runs: 3, max_speed: 19.1, sport: 13, sub_sport: 38, name: "Ski" }),
    "58 min · 11.3 mi · 3 runs · 6,398 ft down · top 43 mph · avg HR 90 (max 123) · 221 kcal");
  // imported before runs were kept: still shows descent, not the lift vert
  assert.equal(watchSummary({ seconds: 3480, avg_hr: null, max_hr: null, calories: null, meters: null, ascent_m: 1987, descent_m: 1950, sport: 13, sub_sport: 38, name: "Ski" }), "58 min · 6,398 ft down");
  assert.equal(watchSummary({ seconds: 3480, avg_hr: null, max_hr: null, calories: null, meters: null, ascent_m: 457, descent_m: 450, sport: 13, sub_sport: 37, name: "Backcountry Ski" }), "58 min · 1,499 ft up · 1,476 ft down");
});

// Dave's week: TRV2 done on the watch but never logged; Sun-Tue logged by hand; Wed a gym session nobody logged
const workouts: any[] = [{ id: "t1", name: "TRV1 Hotel Hip", owner_id: null }, { id: "t2", name: "TRV2 Rings", owner_id: null }, { id: "t3", name: "TRV3 Hotel Upper", owner_id: null }];
const entry = (id: string, date: string, what: string, wid: string | null, kind = "workout") => ({ id, user_id: "u", date, kind, workout_id: wid, what, pain_during: 1, pain_next_am: null, feel: "Good", vert_ft: null, notes: "", created_at: date + "T15:00:00Z" });
const log: any[] = [entry("e-sun", "2026-11-29", "Easy run 20-30 min", null), entry("e-mon", "2026-11-30", "TRV1 Hotel Hip", "t1"), entry("e-tue", "2026-12-01", "TRV3 Hotel Upper", "t3")];
const act = (id: string, profile: string, workout: string | null, seconds = 1800): WatchActivity => ({ id, date: id.slice(0, 10), startedAt: id.slice(0, 10) + "T15:00:00Z", sport: 10, subSport: 20, profile, workout, seconds, meters: null, ascentM: null, descentM: null, avgHr: 120, maxHr: 150, calories: 300 });
const acts = [act("2026-11-28-08-38-14", "Strength", "TRV2 Rings", 2520), act("2026-11-29-09-05-00", "Run", null), act("2026-11-30-07-00-00", "Strength", null), act("2026-12-01-07-00-00", "Strength", "TRV3 Hotel Upper"), act("2026-12-02-07-30-00", "Strength", null)];

test("matches the week: logs the missed TRV2, adds watch details to what was logged, keeps the rest watch-only", () => {
  const steps = reconcile(acts, { log, workouts, activities: [], uid: "u" });
  assert.deepEqual(steps.map((s) => [s.act.date, s.status, s.status === "link" || s.status === "already" ? s.entryId : s.status === "new" ? s.entry.what : null]), [
    ["2026-11-28", "new", "TRV2 Rings"],   // done on the watch, never logged
    ["2026-11-29", "link", "e-sun"],       // watch "Run" = logged "Easy run 20-30 min"
    ["2026-11-30", "link", "e-mon"],       // plain watch "Strength" = the workout logged that day
    ["2026-12-01", "link", "e-tue"],       // followed TRV3 on the watch
    ["2026-12-02", "watch-only", null],    // nothing logged: stays a watch-only gym session
  ]);
  const sat = steps[0];
  assert.ok(sat.status === "new" && sat.entry.workout_id === "t2" && sat.entry.notes === "Garmin · 42 min · avg HR 120");
});
test("re-importing the same files changes nothing", () => {
  const activities: any[] = acts.slice(0, 4).map((a, i) => ({ id: "a" + i, external_id: a.id, date: a.date, name: a.profile, seconds: a.seconds, log_entry_id: ["e-sat", "e-sun", "e-mon", "e-tue"][i], avg_hr: 120, max_hr: 150, calories: 300, meters: null, ascent_m: null }));
  const steps = reconcile(acts, { log: [...log, entry("e-sat", "2026-11-28", "TRV2 Rings", "t2")], workouts, activities, uid: "u" });
  assert.deepEqual(steps.map((s) => s.status), ["already", "already", "already", "already", "watch-only"]);
});
test("one entry takes one watch activity; a backcountry ski fills a tour's missing vert", () => {
  const two = [act("2026-11-30-07-00-00", "Strength", null), act("2026-11-30-18-00-00", "Strength", null)];
  assert.deepEqual(reconcile(two, { log, workouts, activities: [], uid: "u" }).map((s) => s.status), ["link", "watch-only"]);
  const tour = { ...act("2026-12-05-08-00-00", "Backcountry Ski", null), ascentM: 457 };
  const step = reconcile([tour], { log: [entry("e-tour", "2026-12-05", "Tour", null, "tour")], workouts, activities: [], uid: "u" })[0];
  assert.ok(step.status === "link" && step.patch?.vert_ft === 1499);
});
test("a gym session takes a mixed logged session (\"Run + rings circuit\") unless the watch also has that run", () => {
  const mixed = [entry("e-mix", "2026-12-27", "Run + rings circuit", null)];
  const gym = act("2026-12-27-15-00-00", "Strength", null, 3900);
  assert.deepEqual(reconcile([gym], { log: mixed, workouts, activities: [], uid: "u" }).map((s) => s.status === "link" && s.entryId), ["e-mix"]);
  const withRun = [gym, act("2026-12-27-16-30-00", "Run", null)];
  assert.deepEqual(reconcile(withRun, { log: mixed, workouts, activities: [], uid: "u" }).map((s) => s.status), ["watch-only", "link"]);
});
test("the plan picks up the imported TRV2: Saturday goes from skipped to done", () => {
  const items = [["TRV2 Rings", ["t2"]], ["Easy run 20-30 min", []], ["TRV1 Hotel Hip", ["t1"]], ["TRV3 Hotel Upper", ["t3"]], ["Stairwell repeats 15-35 min", []]]
    .map(([title, ids], i) => ({ key: "p" + (i + 1), day: "", title, workout_ids: ids, kind: "workout", note: "" }));
  const data: any = {
    state: { user_id: "u", travel: true, travel_done: { p1: "skipped", p2: "2026-11-29", p3: "2026-11-30", p4: "2026-12-01" }, done: {} },
    plans: [{ id: "tp", owner_id: "u", name: "Travel", kind: "travel", items, updated_at: "2026-11-28T06:00:00Z" }],
    workouts, log: [...log, entry("e-sat", "2026-11-28", "TRV2 Rings", "t2")],
  };
  data.state.active_travel_plan_id = "tp";
  assert.deepEqual(planCatchUp(data, "2026-12-02"), { p1: "2026-11-28" });
  assert.equal((upNext({ ...data, state: { ...data.state, travel_done: { ...data.state.travel_done, p1: "2026-11-28" } } }) as any).item.title, "Stairwell repeats 15-35 min");
});
test("watch details line", () => {
  assert.equal(watchSummary({ seconds: 2520, avg_hr: 118, max_hr: 151, calories: 310, meters: null, ascent_m: null }), "42 min · avg HR 118 (max 151) · 310 kcal");
});
console.log(`${n} passed`);
