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
  // the watch-only gym session saved last time isn't reported again
  const again = reconcile(acts, { log: [...log, entry("e-sat", "2026-11-28", "TRV2 Rings", "t2")], workouts, activities: [...activities, { ...activities[0], id: "a4", external_id: acts[4].id, log_entry_id: null }], uid: "u" });
  assert.deepEqual(again.map((s) => s.status), ["already", "already", "already", "already", "already"]);
});
test("one entry takes one watch activity; a backcountry ski fills a tour's missing vert", () => {
  const two = [act("2026-11-30-07-00-00", "Strength", null), act("2026-11-30-18-00-00", "Strength", null)];
  assert.deepEqual(reconcile(two, { log, workouts, activities: [], uid: "u" }).map((s) => s.status), ["link", "watch-only"]);
  const tour = { ...act("2026-12-05-08-00-00", "Backcountry Ski", null), ascentM: 457 };
  const step = reconcile([tour], { log: [entry("e-tour", "2026-12-05", "Tour", null, "tour")], workouts, activities: [], uid: "u" })[0];
  assert.ok(step.status === "link" && step.patch?.vert_ft === 1499);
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
