// Checks for travel on/off continuity and "logging what's up next counts": npm run test:travel
import assert from "node:assert/strict";
import { canResumeTravel, creditUpNext, restartTravelSet, setTravel, standardTravelSet } from "../src/lib/actions.ts";
import { todayISO, addDays, upNext, planCatchUp, matchAhead, dayFits, placeItems, waitingFor, labelDate } from "../src/lib/rules.ts";
import { weekToStart } from "../src/lib/programWeeks.ts";

// a fake Supabase that applies plan_state updates to an object
function fakeDb(state: any) {
  return {
    state,
    from: () => ({ update: (patch: any) => ({ eq: async () => { Object.assign(state, patch); return { error: null }; } }) }),
  } as any;
}
const today = todayISO();
const items = ["TRV1 Hotel Hip", "TRV2 Hotel Full Body", "TRV1 Hotel Hip", "TRV3 Hotel Upper"].map((t, i) => ({ key: "k" + i, day: "Hotel", title: t, workout_ids: [["t1", "t2", "t1", "t3"][i]], kind: "workout", note: "" }));
const data = (state: any, log: any[] = []): any => ({
  state, log,
  workouts: [{ id: "t1", name: "TRV1 Hotel Hip" }, { id: "t2", name: "TRV2 Hotel Full Body" }, { id: "t3", name: "TRV3 Hotel Upper" }],
  plans: [{ id: "tp", owner_id: "u", name: "Travel", kind: "travel", items }],
});
const traveling = () => ({ user_id: "u", phase: "build", travel: true, active_travel_plan_id: "tp", done: {}, travel_done: { k0: addDays(today, -2), k1: addDays(today, -1) }, travel_info: { gear: "bodyweight", started: addDays(today, -5) }, week: 1 });
let n = 0;
const test = async (name: string, fn: () => Promise<void> | void) => { await fn(); n++; console.log("ok -", name); };

await test("accidental home + back: same trip, progress kept", async () => {
  const db = fakeDb(traveling());
  await setTravel(db, { ...db.state }, false);
  assert.equal(db.state.travel, false);
  assert.equal(db.state.travel_info.ended, today);
  assert.deepEqual(Object.keys(db.state.travel_done), ["k0", "k1"]); // going home doesn't clear it
  assert.equal(canResumeTravel(db.state), true);
  await setTravel(db, { ...db.state }, true);
  assert.equal(db.state.travel, true);
  assert.deepEqual(Object.keys(db.state.travel_done), ["k0", "k1"]);
  assert.equal(db.state.travel_info.ended, undefined);
  assert.equal(db.state.travel_info.started, addDays(today, -5)); // still the same trip
  assert.equal((upNext(data(db.state)) as any).item.key, "k2");
});
await test("a trip after more than 3 days home starts the set over", async () => {
  const db = fakeDb({ ...traveling(), travel: false, travel_info: { gear: "gym", started: addDays(today, -20), ended: addDays(today, -4) } });
  assert.equal(canResumeTravel(db.state), false);
  await setTravel(db, { ...db.state }, true, { gear: "bodyweight" });
  assert.deepEqual(db.state.travel_done, {});
  assert.deepEqual(db.state.travel_info, { gear: "bodyweight", started: today });
});
await test("editing the trip while traveling keeps progress", async () => {
  const db = fakeDb(traveling());
  await setTravel(db, { ...db.state }, true, { returns: addDays(today, 5) });
  assert.deepEqual(Object.keys(db.state.travel_done), ["k0", "k1"]);
  assert.equal(db.state.travel_info.returns, addDays(today, 5));
});
await test("New trip - start over", async () => {
  const db = fakeDb(traveling());
  await restartTravelSet(db, { ...db.state });
  assert.deepEqual(db.state.travel_done, {});
  assert.equal(db.state.travel_info.started, today);
});
await test("logging what's up next counts, however it's logged", async () => {
  const db = fakeDb({ ...traveling(), travel_done: {} });
  assert.equal(await creditUpNext(db, data({ ...db.state }), ["TRV1 Hotel Hip"], today), "TRV1 Hotel Hip");
  assert.equal(db.state.travel_done.k0, today);
  assert.equal(await creditUpNext(db, data({ ...db.state }), ["EZ2 Light Full Body"], today), null); // not what's up next
  assert.equal(Object.keys(db.state.travel_done).length, 1);
});
// a program started Mon Nov 23, so Mon Nov 30 is week 2; week 2 was planned ahead
const prog = { id: "p", user_id: "u", title: "Cat skiing", goal: "", kind: "event", target_date: "2027-01-31", start_date: "2026-11-23", weeks: null, days_per_week: 5, status: "active", phases: [{ name: "Base", weeks: 4, focus: "" }, { name: "Build", weeks: 6, focus: "" }], preferences: {}, notes: "", criteria: [], resumes_id: null, completed_at: null, outcome: "", created_at: "", updated_at: "" };
const wk = (week: number, status: string) => ({ id: "w" + week, program_id: "p", week, plan_kind: "home", items: [{ key: "a", day: "Mon", title: "STR1", workout_ids: [], kind: "workout", note: "" }], status, created_at: "", updated_at: "2026-11-28T00:00:00Z" });
const pdata = (over: any = {}): any => ({
  programs: [prog], weekPlansReady: true, programWeeks: [wk(1, "live"), wk(2, "draft")],
  plans: [{ id: "hp", owner_id: "u", name: "My week", kind: "home", items: [], program_id: "p", program_week: 1 }],
  state: { travel: false, travel_info: {} }, ...over,
});
await test("a planned week starts by itself when it arrives", () => {
  assert.deepEqual(weekToStart(pdata(), "2026-11-29"), null); // still week 1
  assert.equal(weekToStart(pdata(), "2026-11-30")?.week, 2);
});
await test("...but not again once it's the plan, or once it's live", () => {
  assert.equal(weekToStart(pdata({ plans: [{ id: "hp", owner_id: "u", name: "", kind: "home", items: [], program_id: "p", program_week: 2 }] }), "2026-11-30"), null);
  assert.equal(weekToStart(pdata({ programWeeks: [wk(1, "live"), wk(2, "live")] }), "2026-11-30"), null);
  assert.equal(weekToStart(pdata({ programWeeks: [wk(1, "live")] }), "2026-11-30"), null); // nothing planned: coach builds it
});
await test("while traveling it waits for the return date", () => {
  assert.equal(weekToStart(pdata({ state: { travel: true, travel_info: {} } }), "2026-11-30"), null);
  assert.equal(weekToStart(pdata({ state: { travel: true, travel_info: { returns: "2026-12-02" } } }), "2026-12-01"), null);
  assert.equal(weekToStart(pdata({ state: { travel: true, travel_info: { returns: "2026-12-02" } } }), "2026-12-02")?.week, 2);
});
// Dave's travel plan from the coach (saved Sat Nov 28): he didn't do Saturday's TRV2, then logged Sun-Tue by hand
const trip = [["Sat", "TRV2 Rings", ["t2"]], ["Sun", "Easy run 20-30 min", []], ["Mon", "TRV1 Hotel Hip", ["t1"]], ["Tue", "TRV3 Hotel Upper", ["t3"]],
  ["Wed", "Stairwell repeats 15-35 min", []], ["Thu", "TRV1 Hotel Hip", ["t1"]], ["Fri", "Rest - fly home", [], "rest"], ["Sat 12/5", "Resort day", []], ["Sun 12/6", "Resort day + optional SKI3", []]]
  .map(([day, title, ids, kind], i) => ({ key: "p" + (i + 1), day, title, workout_ids: ids, kind: kind ?? "workout", note: "" }));
const logged = (date: string, what: string, wid: string | null, kind = "workout") => ({ id: date + what, user_id: "u", date, kind, workout_id: wid, what, pain_during: 1, pain_next_am: null, feel: "Good", vert_ft: null, notes: "", created_at: date + "T15:00:00Z" });
const tripData = (travel_done: any, log: any[]): any => ({
  state: { user_id: "u", phase: "build", travel: true, active_travel_plan_id: "tp", done: {}, travel_done, travel_info: {}, week: 1 },
  workouts: [{ id: "t1", name: "TRV1 Hotel Hip" }, { id: "t2", name: "TRV2 Rings" }, { id: "t3", name: "TRV3 Hotel Upper" }],
  plans: [{ id: "tp", owner_id: "u", name: "Travel", kind: "travel", items: trip, updated_at: "2026-11-28T18:00:00Z" }], log,
});
const sunToTue = [logged("2026-11-29", "Run", null), logged("2026-11-30", "TRV1 Hotel Hip", "t1"), logged("2026-12-01", "TRV3 Hotel Upper", "t3")];
await test("a missed Saturday no longer freezes the plan: catch-up skips it and ticks Sun-Tue", () => {
  const marks = planCatchUp(tripData({}, sunToTue), "2026-12-02");
  assert.deepEqual(marks, { p1: "skipped", p2: "2026-11-29", p3: "2026-11-30", p4: "2026-12-01" });
  const after = tripData(marks, sunToTue);
  assert.equal((upNext(after) as any).item.title, "Stairwell repeats 15-35 min"); // Wednesday's plan
  assert.equal(planCatchUp(after, "2026-12-02"), null); // nothing left to do: it doesn't run again
});
await test("logs before the plan was saved don't count; one session ticks one item", () => {
  const early = [logged("2026-11-27", "TRV1 Hotel Hip", "t1"), ...sunToTue];
  assert.deepEqual(planCatchUp(tripData({}, early), "2026-12-02"), { p1: "skipped", p2: "2026-11-29", p3: "2026-11-30", p4: "2026-12-01" });
  // Monday's TRV1 already ticked by "Done - log it": not counted again for Thursday's TRV1
  assert.deepEqual(planCatchUp(tripData({ p1: "skipped", p2: "2026-11-29", p3: "2026-11-30" }, sunToTue), "2026-12-02"), { p4: "2026-12-01" });
});
await test("logging reaches the next few items, not the whole plan", () => {
  assert.equal(matchAhead(trip, {}, ["Stairwell repeats 15-35 min"], [], [])?.key, undefined); // 5th item: too far ahead
  assert.deepEqual(matchAhead(trip, { p1: "skipped", p2: "x", p3: "x", p4: "x" }, ["Stairs"], [], []), { key: "p5", title: "Stairwell repeats 15-35 min", skipped: [] });
});
await test("logging Thursday's TRV1 through the app ticks it and skips the missed stairwells", async () => {
  const db = fakeDb({ ...tripData({ p1: "skipped", p2: "a", p3: "b", p4: "c" }, []).state });
  const title = await creditUpNext(db, tripData({ ...db.state.travel_done }, []), ["TRV1 Hotel Hip"], "2026-12-03");
  assert.equal(title, "TRV1 Hotel Hip");
  assert.deepEqual([db.state.travel_done.p5, db.state.travel_done.p6], ["skipped", "2026-12-03"]);
});
await test("a plan saved midweek that lists the days already done: they count (Dave, Dec 2)", () => {
  const savedToday = (log: any[]): any => ({ ...tripData({}, log), plans: [{ id: "tp", owner_id: "u", name: "Travel", kind: "travel", items: trip, updated_at: "2026-12-02T17:00:00Z" }] });
  const week = [logged("2026-11-28", "TRV2 Rings", "t2"), logged("2026-11-29", "Easy run 20-30 min", null), ...sunToTue.slice(1)];
  const marks = planCatchUp(savedToday(week), "2026-12-02");
  assert.deepEqual(marks, { p1: "2026-11-28", p2: "2026-11-29", p3: "2026-11-30", p4: "2026-12-01" });
  assert.equal((upNext({ ...savedToday(week), state: { ...savedToday(week).state, travel_done: marks } }) as any).item.title, "Stairwell repeats 15-35 min");
});
await test("day labels keep old sessions off the wrong day", () => {
  const sat = trip[0], hotel = { ...trip[0], day: "Hotel" }, dated = trip[7]; // "Sat", "Hotel", "Sat 12/5"
  assert.equal(dayFits(sat, "2026-11-28", "2026-12-02"), true);   // last Saturday
  assert.equal(dayFits(sat, "2026-11-21", "2026-12-02"), false);  // a Saturday more than a week before the save
  assert.equal(dayFits(sat, "2026-11-29", "2026-12-02"), false);  // a Sunday
  assert.equal(dayFits(hotel, "2026-11-28", "2026-12-02"), false); // no day: only from the save on
  assert.equal(dayFits(dated, "2026-12-05", "2026-12-02"), true);
  assert.equal(dayFits(dated, "2026-11-28", "2026-12-02"), false);
});
// A program week, Thursday Dec 10: last week's sessions (same shape, same weekdays) must not tick this week's items
{
  const pw = (key: string, day: string, title: string, kind: string, ids: string[] = []) => ({ key, day, title, kind, workout_ids: ids, note: "" });
  const items = [pw("a", "Mon", "STR1", "workout", ["s1"]), pw("b", "Tue", "Rest", "rest"), pw("c", "Wed", "STR2", "workout", ["s2"]), pw("d", "Thu", "Easy run 30 min", "workout"), pw("e", "Fri", "Rest", "rest"), pw("f", "Sat", "Tour", "tour"), pw("g", "Sun", "STR1", "workout", ["s1"])];
  const L = (date: string, what: string, kind = "workout") => ({ id: date + what, date, what, kind, created_at: date + "T18:00:00Z" });
  const log = [L("2026-12-01", "STR1"), L("2026-12-02", "STR2"), L("2026-12-03", "Run"), L("2026-12-04", "Rest", "rest"), L("2026-12-05", "Tour", "tour"), L("2026-12-06", "STR1"), L("2026-12-07", "STR1"), L("2026-12-09", "STR2")];
  const programs = [{ id: "p", start_date: "2026-11-23" }]; // week 3 = Mon Dec 7 - Sun Dec 13
  const weekData = (done: Record<string, string>, updated_at = "2026-12-07T06:00:00Z") => ({
    workouts: [{ id: "s1", name: "STR1" }, { id: "s2", name: "STR2" }], log, programs,
    plans: [{ id: "h", owner_id: "u", kind: "home", items, updated_at, program_id: "p", program_week: 3 }],
    state: { user_id: "u", phase: "build", travel: false, active_home_plan_id: "h", done, travel_done: {} },
  }) as any;
  await test("mid-week: last week's sessions don't tick this program week's items", () => {
    const marks = planCatchUp(weekData({}), "2026-12-10");
    assert.deepEqual(marks, { a: "2026-12-07", b: "skipped", c: "2026-12-09" });
    const after = weekData(marks as Record<string, string>);
    assert.equal((upNext(after) as any).item.key, "d"); // Thursday's run is up next, not "week complete"
    assert.equal(planCatchUp(after, "2026-12-10"), null);
  });
  await test("mid-week: a plan drafted on Sunday doesn't take that Sunday's session", () => {
    assert.deepEqual(planCatchUp(weekData({}, "2026-12-06T20:00:00Z"), "2026-12-10"), { a: "2026-12-07", b: "skipped", c: "2026-12-09" });
  });
  await test("mid-week: marks left by last week's sessions are cleared and the week caught up again", () => {
    const bad = { a: "skipped", b: "skipped", c: "2026-12-02", d: "2026-12-03", e: "2026-12-04", f: "2026-12-05", g: "2026-12-06" };
    const marks = planCatchUp(weekData(bad), "2026-12-10");
    assert.deepEqual(marks, { a: "2026-12-07", b: "skipped", c: "2026-12-09", d: null, e: null, f: null, g: null });
    const done = Object.fromEntries(Object.entries({ ...bad, ...marks }).filter(([, v]) => v != null)) as Record<string, string>;
    assert.equal((upNext(weekData(done)) as any).item.key, "d");
    assert.equal(planCatchUp(weekData(done), "2026-12-10"), null);
  });
  await test("mid-week: a home plan with no program also ignores the week before the save", () => {
    const d = weekData({}, "2026-12-08T06:00:00Z"); // saved Tuesday, no program
    d.plans[0].program_id = null; d.plans[0].program_week = null;
    assert.deepEqual(planCatchUp(d, "2026-12-10"), { a: "2026-12-07", b: "skipped", c: "2026-12-09" });
  });
}
await test("days ahead follow the plan's day labels, not a count from tomorrow", () => {
  const left = trip.slice(7); // Thu Dec 3: Fri's rest is ticked, the resort weekend is left
  const at = placeItems(left, "2026-12-03");
  assert.equal(at.get("2026-12-04"), undefined); // Friday: nothing planned (was showing "Resort")
  assert.equal(at.get("2026-12-05")?.title, "Resort day");
  assert.equal(at.get("2026-12-06")?.title, "Resort day + optional SKI3");
  assert.equal(waitingFor(trip[7], "2026-12-04"), "2026-12-05"); // Friday: today is free, Resort waits for Saturday
  assert.equal(waitingFor(trip[7], "2026-12-05"), null);
  // a missed weekday doesn't wait a week: Thu's TRV1 on a Friday just goes next
  assert.equal(labelDate(trip[5], "2026-12-04"), null);
  const home = ["Mon", "Tue", "Wed"].map((day, i) => ({ key: "h" + i, day, title: day + " workout", workout_ids: [], kind: "workout", note: "" }));
  const shifted = placeItems(home.slice(1), "2026-11-24"); // Tue: missed Monday's, doing it today
  assert.deepEqual([...shifted.entries()].map(([d, it]) => [d, it.key]), [["2026-11-25", "h1"], ["2026-11-26", "h2"]]);
  assert.equal(labelDate({ ...home[0], day: "Sat 1/2" }, "2026-12-20"), "2027-01-02");
});
// a new trip: the last trip's dated travel plan gives way to the hotel set (Dave, Dec 20: Today and the coach showed the Dec 2 trip again)
{
  const lib = [{ id: "w1", name: "TRV1 Hotel Hip", owner_id: null }, { id: "w2", name: "TRV2 Rings", owner_id: null }, { id: "w3", name: "TRV3 Hotel Upper", owner_id: null }];
  const tripDb = (updated_at: string, ended?: string) => {
    const db: any = { state: { user_id: "u", phase: "build", travel: false, active_travel_plan_id: "tp", done: { r1: "x" }, travel_done: { p1: "x" }, travel_info: ended ? { ended } : {}, week: 1 }, plan: { id: "tp", updated_at, items: trip } };
    db.from = (t: string) => t === "plans"
      ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.plan, error: null }) }) }), update: (patch: any) => ({ eq: async () => { Object.assign(db.plan, patch); return { error: null }; } }) }
      : { update: (patch: any) => ({ eq: async () => { Object.assign(db.state, patch); return { error: null }; } }) };
    return db;
  };
  await test("a new trip starts on the hotel set, not the last trip's dated plan; home progress kept", async () => {
    assert.deepEqual(standardTravelSet(lib).map((i) => i.title), ["TRV1 Hotel Hip", "TRV2 Rings", "TRV1 Hotel Hip", "TRV3 Hotel Upper"]);
    const db = tripDb("2026-12-02T18:00:00Z", "2026-12-06");
    await setTravel(db, { ...db.state }, true, { gear: "bodyweight" }, { workouts: lib });
    assert.equal(db.plan.items[0].title, "TRV1 Hotel Hip");
    assert.equal(db.plan.items.length, 4);
    assert.deepEqual(db.state.travel_done, {});
    assert.deepEqual(db.state.done, { r1: "x" });
  });
  await test("a travel plan saved for this trip (after the last one ended) is kept", async () => {
    const db = tripDb(today + "T08:00:00Z", addDays(today, -10));
    await setTravel(db, { ...db.state }, true, {}, { workouts: lib });
    assert.equal(db.plan.items, trip);
  });
}
console.log(`${n} passed`);
