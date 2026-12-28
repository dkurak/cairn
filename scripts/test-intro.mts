// Checks for the quick intro form: npm run test:intro
import assert from "node:assert/strict";
import { alreadyTold, introStarted, introText, isQuickMessage, mergeField, mergedIntro, questionsToAsk, quickMessage, refreshDue } from "../src/lib/quickIntro.ts";

// answers become short intro text
const a = { goals: ["Get stronger"], days: 3, minutes: 30, where: "Gym", level: "Some", enjoy: ["Running", "Hiking"], pain: "yes" as const, painWhere: "left knee", watch: "no" as const };
assert.deepEqual(introText(a), {
  schedule: "3 days a week, 30 min a session", equipment: "Gym", experience: "Fitness now: some", likes: "Running, Hiking",
  injuries: "Bothering them now: left knee", watch: "No Garmin workouts",
});
assert.equal(introText({ minutes: 60 }).schedule, "60+ min a session");

// halfway through the chat intro: what they said is kept, the form's answer goes in front
assert.equal(mergeField("Running", "loves trail runs in summer", undefined), "Running - loves trail runs in summer");
assert.equal(mergeField(undefined, "loves trail runs", undefined), "loves trail runs");
assert.equal(mergeField(undefined, "", undefined), undefined);
// a redo replaces only what the last form wrote
assert.equal(mergeField("Hiking", "Running - loves trail runs", "Running"), "Hiking - loves trail runs");
assert.equal(mergeField("Hiking", "Running", "Running"), "Hiking");

const now = "2026-12-28T12:00:00Z";
const first = mergedIntro({ likes: "loves trail runs", injuries: "old ACL on the right" }, { enjoy: ["Running"], days: 3 }, now);
assert.equal(first.likes, "Running - loves trail runs");
assert.equal(first.injuries, "old ACL on the right");
assert.equal(first.schedule, "3 days a week");
assert.equal(first.quick.at, now);
const again = mergedIntro(first, { enjoy: ["Hiking"], days: 4 }, now);
assert.equal(again.likes, "Hiking - loves trail runs");
assert.equal(again.schedule, "4 days a week");

// picking up the intro: questions they already answered in chat are skipped; a refresh asks everything
const mid = { intro: { likes: "skiing", injuries: "bad back" }, goals: "" };
assert.deepEqual(questionsToAsk(mid, "start"), ["goals", "week", "where", "level", "watch"]);
assert.deepEqual(alreadyTold(mid), ["likes", "injuries"]);
assert.equal(questionsToAsk(mid, "refresh").length, 7);
assert.equal(questionsToAsk({ intro: {}, goals: "Ski all day" }, "start").includes("goals"), false);
// answered by the form last time: asked again (prefilled), not counted as "told the coach"
assert.equal(questionsToAsk({ intro: first, goals: "" }, "start").includes("enjoy"), true);
assert.deepEqual(alreadyTold({ intro: first, goals: "" }), ["injuries"]);

// started = not done and something saved
assert.equal(introStarted({ onboarded_at: null, intro: { likes: "x" } }), true);
assert.equal(introStarted({ onboarded_at: null, intro: {} }), false);
assert.equal(introStarted({ onboarded_at: now, intro: { likes: "x" } }), false);

// the message to the coach
const m = quickMessage({ ...a, extra: "race in May" }, "start");
assert.ok(isQuickMessage(m));
assert.ok(m.includes("- Week: 3 days a week, 30 min a session") && m.includes("- Pain or injury now: left knee") && m.includes("- Also: race in May"));
assert.ok(quickMessage({}, "refresh").startsWith("My refresh:"));
assert.equal(isQuickMessage("my quick start"), false);

// refresh nudge: 4 weeks with no plan, goals or program change
const prof = (x: object) => ({ display_name: "S", role: "member", onboarded_at: "2026-10-01T00:00:00Z", ...x }) as any;
const at = new Date("2026-12-28T12:00:00Z");
assert.equal(refreshDue({ plans: [{ updated_at: "2026-11-20T00:00:00Z", items: [{}] }] as any, programs: [], profile: prof({}) }, at), 38);
assert.equal(refreshDue({ plans: [{ updated_at: "2026-12-20T00:00:00Z", items: [{}] }] as any, programs: [], profile: prof({}) }, at), null);
assert.equal(refreshDue({ plans: [], programs: [], profile: prof({ goals_updated_at: "2026-12-10T00:00:00Z" }) }, at), null);
assert.equal(refreshDue({ plans: [], programs: [], profile: prof({ onboarded_at: null }) }, at), null);
assert.equal(refreshDue({ plans: [], programs: [], profile: prof({}) }, at), null); // no plan yet: nothing to refresh

console.log("intro: all checks pass");
