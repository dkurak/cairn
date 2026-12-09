// Tests for the People page numbers. Run: npm run test:board
import assert from "node:assert/strict";
import { dayStrip, rank, scoreFor, scoresFor, statusOf, weekStreak, type BoardPerson } from "../src/lib/board";
import { ago } from "../src/lib/format";

const today = "2026-12-08"; // a Tuesday
const s = (date: string, group: any = "gym", vert = 0) => ({ date, group, vert });

// a day counts once, the window includes today and stops at its first day, the future doesn't count
const sess = [s("2026-12-08"), s("2026-12-08", "run"), s("2026-12-02", "tour", 2000), s("2026-12-01", "tour", 900), s("2026-12-09"), s("2026-12-03", "other")];
assert.deepEqual(scoreFor(sess, today, 7), { days: 3, sessions: 4, variety: 3, vert: 2000 });
assert.equal(scoresFor(sess, today)["4w"].vert, 2900);

// streak: an empty week so far doesn't break it, a missed week does
assert.equal(weekStreak(["2026-12-08", "2026-12-01", "2026-11-24"], today), 3);
assert.equal(weekStreak(["2026-12-01", "2026-11-24"], today), 2);
assert.equal(weekStreak(["2026-12-08", "2026-11-24"], today), 1);
assert.equal(weekStreak([], today), 0);

const strip = dayStrip(new Set(["2026-12-08"]), new Set(["2026-12-08", "2026-12-07", "2026-11-25"]), today);
assert.deepEqual([strip.length, strip[13], strip[12], strip[0]], [14, "train", "open", "open"]);

const now = +new Date("2026-12-08T18:00:00Z");
assert.deepEqual([null, "2026-12-02T00:00:00Z", "2026-11-25T00:00:00Z", "2026-10-01T00:00:00Z"].map((x) => statusOf(x, now)), ["invited", "active", "quiet", "away"]);
assert.equal(ago(new Date(now - 30000).toISOString(), now), "just now");
assert.equal(ago(new Date(now - 45 * 60000).toISOString(), now), "45 min ago");
assert.equal(ago(new Date(now - 5 * 86400000).toISOString(), now), "5 days ago");

// ties share a place; nothing yet = no place
const p = (name: string, days: number) => ({ name, streak: 0, scores: { "4w": { days } } }) as unknown as BoardPerson;
assert.deepEqual(rank([p("D", 0), p("C", 2), p("B", 5), p("A", 5)], "days", "4w").map((r) => [r.person.name, r.rank]), [["A", 1], ["B", 1], ["C", 3], ["D", null]]);

console.log("board: all good");
