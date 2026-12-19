// The week follows what was done: npm run test:weekdone
import assert from "node:assert/strict";
import { restateDoneDays, weekSoFarLine } from "../src/lib/weekDone.ts";
import { planCatchUp } from "../src/lib/rules.ts";

const workouts: any[] = [
  { id: "str1", name: "STR1 Squat Bench" }, { id: "ski2", name: "SKI2 Hip Endurance" },
  { id: "ski6", name: "SKI6 Downhill" }, { id: "ski3", name: "SKI3 Mobility Recov" },
];
let c = 0;
const e = (date: string, what: string, kind = "workout", x: any = {}) => ({ id: `e${++c}`, user_id: "u", date, kind, workout_id: workouts.find((w) => w.name === what)?.id ?? null, what, pain_during: null, pain_next_am: null, feel: null, vert_ft: null, notes: "", created_at: `${date}T1${c % 10}:00:00Z`, ...x });
// Dave's week of 12/14 (Mon) - 12/20 (Sun); today Sat 12/19
const log = [
  e("2026-12-14", "STR1 Squat Bench"),
  e("2026-12-15", "Resort ski"),
  e("2026-12-16", "SKI2 Hip Endurance"), e("2026-12-16", "Resort ski"),
  e("2026-12-17", "Tour", "tour", { vert_ft: 2360, pain_during: 2, pain_next_am: 0 }),
  e("2026-12-18", "SKI6 Downhill", "workout", { pain_during: 4 }),
];
const it = (day: string, title: string, ids: string[] = [], kind = "workout") => ({ key: "", day, title, workout_ids: ids, kind, note: "" }) as any;
// what the coach wrote: the original plan
const proposal = [
  it("Mon", "STR1 Squat Bench", ["str1"]), it("Tue", "SKI2 Hip Endurance", ["ski2"]), it("Wed", "SKI6 Downhill", ["ski6"]),
  it("Thu", "Rest", [], "rest"), it("Sat", "Resort ski - easy with friends"), it("Sun", "Rest - drive to Austin", [], "rest"),
];
const today = "2026-12-19";
let n = 0;
const test = (name: string, fn: () => void) => { fn(); n++; console.log("ok -", name); };

test("past days become what was logged, today and later stay", () => {
  const r = restateDoneDays(proposal, log as any, workouts, today);
  assert.deepEqual(r.items.map((i) => `${i.day} ${i.title}`), [
    "Mon STR1 Squat Bench", "Tue Resort ski", "Wed SKI2 Hip Endurance + Resort ski", "Thu Tour 2,360 ft", "Fri SKI6 Downhill",
    "Sat Resort ski - easy with friends", "Sun Rest - drive to Austin",
  ]);
  assert.deepEqual(r.changed, ["Tue", "Wed", "Thu", "Fri"]);
  assert.equal(r.items[3].kind, "tour");
  assert.match(r.items[3].note, /Done 12\/17 - pain 2 during, 0 next morning/);
  assert.deepEqual(r.items[2].workout_ids, ["ski2"]);
  assert.deepEqual(r.items.map((i) => i.key), ["p1", "p2", "p3", "p4", "p5", "p6", "p7"]);
});

test("saved, every done day ticks and today is up next", () => {
  const items = restateDoneDays(proposal, log as any, workouts, today).items;
  const data: any = { log, workouts, plans: [{ id: "h", owner_id: "u", kind: "home", items, updated_at: `${today}T15:00:00Z` }], state: { travel: false, active_home_plan_id: "h", done: {} } };
  const marks = planCatchUp(data, today)!;
  assert.deepEqual(marks, { p1: "2026-12-14", p2: "2026-12-15", p3: "2026-12-16", p4: "2026-12-17", p5: "2026-12-18" });
});

test("a coach restatement that already matches keeps its wording", () => {
  const good = [it("Mon", "STR1", ["str1"]), it("Tue", "Resort ski"), it("Wed", "SKI2 Hip Endurance + Resort ski", ["ski2"]), it("Thu", "Tour - top of Paradise 2,360 ft", [], "tour"), it("Fri", "SKI6", ["ski6"]), it("Sat", "Resort ski - easy")];
  const r = restateDoneDays(good, log as any, workouts, today);
  assert.deepEqual(r.changed, []);
  assert.equal(r.items[3].title, "Tour - top of Paradise 2,360 ft");
});

test("a logged day the proposal left out is added in order", () => {
  const r = restateDoneDays([it("Mon", "STR1", ["str1"]), it("Sat", "Resort ski")], log as any, workouts, today);
  assert.deepEqual(r.items.map((i) => i.day), ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
});

test("today: a logged session replaces its item, what's still to come stays", () => {
  const l2 = [...log, e("2026-12-19", "SKI3 Mobility Recov")];
  const r = restateDoneDays([it("Sat", "Resort ski"), it("Sat", "SKI2 Hip Endurance", ["ski2"]), it("Sun", "Rest", [], "rest")], l2 as any, workouts, today);
  const sat = r.items.filter((i) => i.day === "Sat").map((i) => i.title);
  assert.deepEqual(sat, ["SKI3 Mobility Recov", "Resort ski", "SKI2 Hip Endurance"]);
});

test("days before the window (a program starting today) are left alone", () => {
  const r = restateDoneDays(proposal, log as any, workouts, today, today);
  assert.deepEqual(r.changed, []);
});

test("plans not labelled by weekday are left alone", () => {
  const r = restateDoneDays([it("Hotel", "TRV1"), it("Day 2", "TRV2")], log as any, workouts, today);
  assert.deepEqual(r.changed, []);
});

test("the coach sees each day and what it ticked", () => {
  const line = weekSoFarLine(log as any, today, { items: [it("Thu", "Rest", [], "rest")].map((x) => ({ ...x, key: "k4" })) }, { k4: "skipped" });
  assert.match(line, /Thu 12\/17: Tour 2360 ft \(pain 2\)/);
  assert.match(line, /Sat 12\/19 \(today\): nothing logged/);
  assert.match(line, /Skipped: k4 Thu Rest/);
});
console.log(`${n} passed`);
