// Checks for the admin People progress view: npm run test:people
import assert from "node:assert/strict";
import { progressOf, type PersonFacts } from "../src/lib/people.ts";

const base: PersonFacts = { joined: "2026-12-24", last_sign_in: null, intro_done: false, intro_started: false, coach_msgs: 0, last_coach: null, program: null, plan_items: 0, sessions: [], checks: [], seen: [] };
const today = "2026-12-28";

let g = progressOf(base, today);
assert.equal(g.stage, "Hasn't signed in");
assert.equal(g.steps.filter((s) => s.done).length, 1);
assert.equal(g.last_seen, null);

g = progressOf({ ...base, last_sign_in: "2026-12-25T03:00:00Z", seen: ["2026-12-25"] }, today);
assert.equal(g.stage, "Signed in, hasn't talked to the coach");
assert.equal(g.last_seen, "2026-12-25");
assert.equal(g.days_open_14, 1);

g = progressOf({ ...base, last_sign_in: "2026-12-25T03:00:00Z", coach_msgs: 9, last_coach: "2026-12-25T04:00:00Z", intro_started: true }, today);
assert.equal(g.stage, "Stopped partway through the intro");
assert.equal(g.steps.find((s) => s.key === "intro")?.label, "Intro started, not finished");

g = progressOf({ ...base, last_sign_in: "2026-12-25T03:00:00Z", coach_msgs: 9, intro_started: true, intro_done: true }, today);
assert.equal(g.stage, "No plan yet");
g = progressOf({ ...base, last_sign_in: "2026-12-25T03:00:00Z", coach_msgs: 9, intro_done: true, program: "active" }, today);
assert.equal(g.stage, "Has a plan, nothing logged");

g = progressOf({ ...base, last_sign_in: "2026-12-25T03:00:00Z", coach_msgs: 9, intro_done: true, plan_items: 7, sessions: ["2026-12-27", "2026-12-10"], checks: ["2026-12-28"] }, today);
assert.equal(g.stage, "Logged, not regular yet");
assert.equal(g.steps.find((s) => s.key === "first")?.when, "2026-12-10");
assert.equal(g.sessions_7, 1);
assert.equal(g.sessions_30, 2);
assert.equal(g.checks_30, 1);
assert.equal(g.last_seen, "2026-12-28");

g = progressOf({ ...base, last_sign_in: "2026-12-25T03:00:00Z", coach_msgs: 9, intro_done: true, plan_items: 7, sessions: ["2026-12-27", "2026-12-22", "2026-12-15", "2026-12-14"] }, today);
assert.equal(g.stage, "Logging regularly");
assert.equal(g.sessions_7, 2);

console.log("people: ok");
