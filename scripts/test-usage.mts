// Checks for usage tracking helpers: npm run test:usage
import assert from "node:assert/strict";
import { pageOf, tidyLabel, summarizeUsage, spent } from "../src/lib/usage.ts";

assert.equal(pageOf("/"), "/");
assert.equal(pageOf("/day/2026-12-19"), "/day");
assert.equal(pageOf("/plan/program/abc/week/3"), "/plan/program");
assert.equal(pageOf("/library/123e4567"), "/library/[id]");
assert.equal(pageOf("/history/?x=1"), "/history");
assert.equal(tidyLabel("  Done -\n log it "), "Done - log it");
assert.equal(tidyLabel("Delete the 2026-12-03 weight"), "Delete the <date> weight");
assert.equal(tidyLabel("Sat, Dec 13"), "<date>");
assert.equal(tidyLabel("7"), "#");
assert.equal(tidyLabel(""), null);
assert.equal(spent(40000), "40s");
assert.equal(spent(12 * 60000), "12m");
assert.equal(spent(190 * 60000), "3h 10m");

const ev = (at: string, kind: "view" | "tap", path: string, extra: any = {}) => ({ at, kind, path, tile: null, target: null, ms: null, ...extra });
const s = summarizeUsage([
  ev("2026-12-18T10:00:00Z", "view", "/", { ms: 60000 }),
  ev("2026-12-19T10:00:00Z", "view", "/", { ms: 30000 }),
  ev("2026-12-19T10:01:00Z", "tap", "/", { tile: "Up next", target: "Done - log it" }),
  ev("2026-12-19T10:02:00Z", "tap", "/", { tile: "Up next", target: "Done - log it" }),
  ev("2026-12-19T10:03:00Z", "tap", "/", { tile: "Up next", target: "Skip" }),
  ev("2026-12-19T11:00:00Z", "view", "/body", { ms: 5000 }),
]);
assert.deepEqual(s.pages.map((p) => [p.page, p.visits, p.ms, p.days]), [["/", 2, 90000, 2], ["/body", 1, 5000, 1]]);
assert.equal(s.pages[0].last, "2026-12-19T10:03:00Z");
assert.deepEqual(s.taps.map((t) => [t.target, t.count]), [["Done - log it", 2], ["Skip", 1]]);
assert.deepEqual(s.tiles, [{ page: "/", tile: "Up next", count: 3 }]);
console.log("usage: ok");
