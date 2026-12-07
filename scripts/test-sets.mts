// Checks for workout sets and the intro interview flag: npm run test:sets
import assert from "node:assert/strict";
import { myWorkouts, needsIntro, normalizeSets, setOf, sharedSets, usesSet } from "../src/lib/sets.ts";

const w = (id: string, category: string, owner_id: string | null = null, collection: string | null = null): any => ({ id, name: id, category, owner_id, collection });
const workouts = [
  w("SKI1", "SKI"), w("SKI2", "SKI"), w("CC01", "CC"), w("TRV1", "TRV"),
  w("CCS1", "CC", null, "CC 2.0"), w("CCS2", "CC", null, "CC 2.0"), w("CCS3", "CC", null, "CC 2.0"),
  w("Mine", "CUSTOM", "u"),
];

// a workout's set is its collection, else its category
assert.equal(setOf(workouts[0]), "SKI");
assert.equal(setOf(workouts[4]), "CC 2.0");
assert.equal(setOf(w("x", "STR", null, "  ")), "STR");

// shared sets, biggest first; private workouts aren't a set
assert.deepEqual(sharedSets(workouts), [{ name: "CC 2.0", count: 3 }, { name: "SKI", count: 2 }, { name: "CC", count: 1 }, { name: "TRV", count: 1 }]);

// no choice = every set
assert.equal(usesSet({ library: null }, "SKI"), true);
assert.equal(usesSet({}, "SKI"), true);
assert.equal(usesSet({ library: ["CC 2.0"] }, "SKI"), false);

// normalizing: case-insensitive, unknowns dropped, all or nothing = null
assert.deepEqual(normalizeSets(["cc 2.0", "trv", "nope"], workouts), ["CC 2.0", "TRV"]);
assert.equal(normalizeSets([], workouts), null);
assert.equal(normalizeSets(["SKI", "CC", "CC 2.0", "TRV"], workouts), null);

// my workouts: own + my sets + anything in my plans (the travel set from signup)
const plans: any[] = [{ owner_id: "u", items: [{ workout_ids: ["TRV1"] }] }];
const mine = myWorkouts({ workouts, plans, profile: { library: ["CC 2.0"] } as any }).map((x) => x.id);
assert.deepEqual(mine, ["TRV1", "CCS1", "CCS2", "CCS3", "Mine"]);
assert.equal(myWorkouts({ workouts, plans: [], profile: { library: null } as any }).length, workouts.length);

// the intro: only an explicit null means "not done" (no migration = undefined = done)
assert.equal(needsIntro({ onboarded_at: null }), true);
assert.equal(needsIntro({ onboarded_at: "2026-12-07T00:00:00Z" }), false);
assert.equal(needsIntro({}), false);

console.log("sets: all good");
