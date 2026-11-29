// Checks for goal program math: npm run test:programs
import assert from "node:assert/strict";
import { effectivePhases, evaluateCriteria, needsNewWeek, positionLabel, programPosition, programWeeks } from "../src/lib/programs.ts";
import type { Program } from "../src/lib/types.ts";
import { programChanges } from "../src/lib/programInput.ts";

const base: Program = {
  id: "p1", user_id: "u", title: "Jan 18 big day", goal: "", kind: "event", target_date: "2027-01-18", start_date: "2026-11-27",
  weeks: null, days_per_week: 4, status: "active", notes: "", preferences: {}, created_at: "", updated_at: "",
  criteria: [], resumes_id: null, completed_at: null, outcome: "",
  phases: [{ name: "Base", weeks: 3, focus: "aerobic" }, { name: "Build", weeks: 3, focus: "long days" }, { name: "Peak", weeks: 1, focus: "big day sim" }, { name: "Taper", weeks: 1, focus: "fresh legs" }],
};
// Program weeks run Monday-Sunday (lib/programs.ts mondayOf). `base` starts Fri Nov 27, so week 1 is the short
// Fri-Sun Nov 27-29 and week 2 starts Mon Nov 30. The event (Mon Jan 18) falls in week 9 = the week of Jan 18.
// Phases 3/3/1/1 = 8, so Base stretches to 4: Base wk 1-4 (to Dec 20), Build 5-7 (Dec 21 - Jan 10), Peak 8 (Jan 11-17), Taper 9.
let n = 0;
const test = (name: string, fn: () => void) => { fn(); n++; console.log("ok -", name); };

test("event length: Monday weeks from the start's week to the event's week", () => assert.equal(programWeeks(base), 9));
test("week 1 on the start day, Base phase", () => {
  const p = programPosition(base, "2026-11-27");
  assert.deepEqual([p.week, p.phase, p.phaseIndex, p.daysToTarget, p.over], [1, "Base", 0, 52, false]);
});
test("Base runs through week 4, Build starts week 5 (Mon Dec 21)", () => {
  assert.deepEqual([programPosition(base, "2026-11-30").week, programPosition(base, "2026-11-30").phase], [2, "Base"]); // a Monday starts week 2
  assert.deepEqual([programPosition(base, "2026-12-20").week, programPosition(base, "2026-12-20").phase], [4, "Base"]);
  assert.deepEqual([programPosition(base, "2026-12-21").week, programPosition(base, "2026-12-21").phase], [5, "Build"]);
  assert.equal(programPosition(base, "2027-01-15").phase, "Peak"); // the week before the event
});
test("last week is Taper, event day not over", () => {
  const p = programPosition(base, "2027-01-18");
  assert.deepEqual([p.week, p.phase, p.daysToTarget, p.over], [9, "Taper", 0, false]);
});
test("after the event it's over", () => assert.equal(programPosition(base, "2027-01-19").over, true));
test("label", () => assert.equal(positionLabel(base, programPosition(base, "2026-12-21")), "Week 5 of 9 · Build · 28 days to Jan 18"));
test("ongoing programs cycle their phases", () => {
  const p: Program = { ...base, kind: "ongoing", target_date: null, phases: [{ name: "Load", weeks: 3, focus: "" }, { name: "Easy", weeks: 1, focus: "" }] };
  assert.equal(programPosition(p, "2026-12-18").phase, "Easy"); // week 4
  assert.equal(programPosition(p, "2026-12-25").phase, "Load"); // week 5 starts the cycle again
  assert.equal(programPosition(p, "2026-12-25").over, false);
});
test("needs a new week when the plan is for an older week", () => {
  const data = { programs: [base] };
  const plan = { id: "pl", owner_id: "u", name: "", kind: "home" as const, items: [], program_id: "p1", program_week: 1 };
  assert.equal(needsNewWeek(data, plan, "2026-11-29"), null); // Sunday: still week 1
  assert.equal(needsNewWeek(data, plan, "2026-11-30")?.pos.week, 2); // Monday: week 2
  assert.equal(needsNewWeek(data, plan, "2026-12-04")?.pos.week, 2);
  assert.equal(needsNewWeek(data, { ...plan, program_id: null, program_week: null }, "2026-11-28")?.pos.week, 1); // plan not tied to it yet
  assert.equal(needsNewWeek({ programs: [{ ...base, status: "paused" }] }, plan, "2026-12-04"), null);
});
test("event started late: base is shorter, taper still lands on the date", () => {
  const late = { ...base, start_date: "2026-12-11" }; // Fri: weeks of Dec 7 ... Jan 18 = 7, phases add up to 8
  assert.equal(programWeeks(late), 7);
  assert.equal(programPosition(late, "2026-12-11").phase, "Base"); // Base trimmed to 2 weeks
  assert.equal(programPosition(late, "2026-12-18").phase, "Base");
  assert.equal(programPosition(late, "2026-12-21").phase, "Build");
  assert.equal(programPosition(late, "2027-01-15").phase, "Peak");
  assert.equal(programPosition(late, "2027-01-18").phase, "Taper");
});
test("event planned early: phases still end on the date", () => {
  const early = { ...base, start_date: "2026-11-13" }; // Fri: weeks of Nov 9 ... Jan 18 = 11, Base stretches to 6
  assert.equal(programWeeks(early), 11);
  assert.equal(programPosition(early, "2026-11-13").phase, "Base");
  assert.equal(programPosition(early, "2027-01-15").phase, "Peak");
  assert.equal(programPosition(early, "2027-01-18").phase, "Taper");
});
test("phase bar weeks always add up to the weeks left", () => {
  assert.deepEqual(effectivePhases({ ...base, start_date: "2026-11-06" }).map((x) => x.weeks), [7, 3, 1, 1]); // weeks of Nov 2 ... Jan 18 = 12
  assert.deepEqual(effectivePhases({ ...base, start_date: "2026-12-11" }).map((x) => x.weeks), [2, 3, 1, 1]); // 7
  assert.deepEqual(effectivePhases({ ...base, start_date: "2027-01-01" }).map((x) => [x.name, x.weeks]), [["Build", 2], ["Peak", 1], ["Taper", 1]]); // 4: Base gone, Build trimmed
  for (const start of ["2026-11-06", "2026-11-27", "2026-12-11", "2027-01-01"]) {
    const p = { ...base, start_date: start };
    assert.equal(effectivePhases(p).reduce((a, x) => a + x.weeks, 0), programWeeks(p), start);
  }
});
// a hip rehab milestone, started Sun Nov 22 after the tour: week 1 is just that Sunday, week 2 starts Mon Nov 23
const rehab: Program = { ...base, title: "Hip rehab", kind: "milestone", target_date: "2026-12-15", start_date: "2026-11-22",
  phases: [{ name: "Calm", weeks: 1, focus: "" }, { name: "Load", weeks: 2, focus: "" }, { name: "Return", weeks: 1, focus: "" }],
  criteria: [
    { kind: "pain_streak", label: "Hip 0-1 for 7 days", max: 1, days: 7 },
    { kind: "sessions", label: "4 sessions at pain 2 or less", max_pain: 2, count: 4, days: 10 },
    { kind: "tour", label: "Clean short tour", max_pain: 3 },
  ] };
const hip = { id: "hip", user_id: "u", name: "Right hip flexor", is_primary: true, active: true };
const check = (date: string, pain: number) => ({ id: date, area_id: "hip", date, pain, note: "" });
const sess = (date: string, pain: number, kind = "workout", extra = {}) => ({ id: date + kind, user_id: "u", date, kind, workout_id: null, what: kind, pain_during: pain, pain_next_am: null, feel: null, vert_ft: null, notes: "", created_at: date, ...extra });
const now = { areas: [hip], checks: [check("2026-11-22", 6), check("2026-11-23", 3), check("2026-11-24", 1), check("2026-11-25", 1), check("2026-11-26", 0), check("2026-11-27", 0)],
  log: [sess("2026-11-23", 3), sess("2026-11-24", 1), sess("2026-11-26", 1)] } as any;
test("rehab today: hip streak 4 of 7, 2 of 4 sessions, no tour yet", () => {
  const r = evaluateCriteria(rehab, now, "2026-11-27");
  assert.deepEqual(r.results.map((x) => [x.met, x.progress]), [[false, "4 of 7 days"], [false, "2 of 4"], [false, "not yet"]]);
  assert.equal(r.allMet, false);
});
test("today unchecked still counts yesterday's streak; a missed day breaks it", () => {
  const noToday = { ...now, checks: now.checks.filter((c: any) => c.date !== "2026-11-27") };
  assert.equal(evaluateCriteria(rehab, noToday, "2026-11-27").results[0].progress, "3 of 7 days");
  const gap = { ...now, checks: now.checks.filter((c: any) => c.date !== "2026-11-25") };
  assert.equal(evaluateCriteria(rehab, gap, "2026-11-27").results[0].progress, "2 of 7 days");
});
test("rehab done a week later: all met", () => {
  const later = { ...now,
    checks: [...now.checks, ...["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01"].map((d) => check(d, 0))],
    log: [...now.log, sess("2026-11-28", 1), sess("2026-11-29", 2), sess("2026-11-30", 2, "tour", { pain_next_am: 0, vert_ft: 1200 })] };
  const r = evaluateCriteria(rehab, later, "2026-12-01");
  assert.equal(r.allMet, true, JSON.stringify(r.results));
});
test("a tour waiting on its morning check says so", () => {
  const t = { ...now, log: [...now.log, sess("2026-11-27", 2, "tour", { pain_next_am: null })] };
  assert.equal(evaluateCriteria(rehab, t, "2026-11-27").results[2].progress, "waiting on next-morning check");
});
test("milestones have no end week and don't go 'over'; last phase holds", () => {
  const p = programPosition(rehab, "2027-01-10");
  assert.deepEqual([p.totalWeeks, p.over, p.phase], [null, false, "Return"]);
  assert.equal(positionLabel(rehab, programPosition(rehab, "2026-11-27"), { met: 1, total: 3 }), "Week 2 · Load · 1 of 3 checks met · aiming for Dec 15");
});
test("update: only real changes, before and after", () => {
  const r = programChanges(rehab, { target_date: "2026-12-20", days_per_week: 4, title: "Hip rehab" }, "2026-11-27");
  assert.ok(!("error" in r));
  if (!("error" in r)) {
    assert.deepEqual(Object.keys(r.after).sort(), ["target_date"]); // days_per_week and title were already those values
    assert.deepEqual([r.before.target_date, r.after.target_date], ["2026-12-15", "2026-12-20"]);
  }
});
test("update: swap the tour check for a bigger one, keep the others", () => {
  const crit = [rehab.criteria[0], rehab.criteria[1], { kind: "tour", label: "Clean 1,500 ft tour", max_pain: 3, min_vert: 1500 }];
  const r = programChanges(rehab, { criteria: crit }, "2026-11-27");
  if ("error" in r) throw new Error(r.error);
  assert.equal(r.after.criteria?.[2].kind === "tour" && r.after.criteria[2].min_vert, 1500);
});
test("update: preferences merge, empty string clears a key", () => {
  const p = { ...rehab, preferences: { session_minutes: 25, rest_days: "Fri" } };
  const r = programChanges(p, { preferences: { session_minutes: 40, rest_days: "" } }, "2026-11-27");
  if ("error" in r) throw new Error(r.error);
  assert.deepEqual(r.after.preferences, { session_minutes: 40 });
});
test("update: guards", () => {
  assert.ok("error" in programChanges(rehab, { criteria: [] }, "2026-11-27")); // milestone needs checks
  assert.ok("error" in programChanges(base, { target_date: "2026-11-01" }, "2026-11-27")); // past event date
  assert.ok("error" in programChanges(base, { target_date: "" }, "2026-11-27")); // event without a date
  assert.ok("error" in programChanges(base, { days_per_week: 4 }, "2026-11-27")); // nothing changes
  const toMilestone = programChanges(base, { kind: "milestone", criteria: [{ kind: "manual", label: "Feels ready" }] }, "2026-11-27");
  assert.ok(!("error" in toMilestone) && toMilestone.after.kind === "milestone");
});
console.log(`${n} passed`);
