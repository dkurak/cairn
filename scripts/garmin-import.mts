/**
 * Import watch activities into Cairn and match them to your log. Run on your own computer (needs .env.local).
 *
 *   1. Copy the watch's activity files (GARMIN/Activity/*.fit, or a Garmin export) into data/garmin-watch/
 *      - copying everything every time is fine; that folder is kept out of git
 *   2. npm run garmin:import              dry run: lists what it will pair, log or keep, and skips what is already in
 *   3. npm run garmin:import -- --apply   saves it
 *
 * Options: a folder path (default data/garmin-watch), --email you@x (default ADMIN_EMAIL), --all (list everything).
 * Matching (src/lib/garmin/reconcile.ts): a Cairn workout you followed on the watch becomes that workout; a session
 * you already logged that day gets the watch's time / HR / calories; one you didn't log is logged; a plain gym
 * session with nothing logged stays watch-only (History still counts it). Re-running never duplicates anything.
 */
import { createClient } from "@supabase/supabase-js";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { readActivityFit, type WatchActivity } from "../src/lib/garmin/activityFit.ts";
import { reconcile, watchSummary, type ImportStep } from "../src/lib/garmin/reconcile.ts";
import { saveImport } from "../src/lib/garmin/importWrite.ts";

const args = process.argv.slice(2);
const flag = (k: string) => args.includes(k);
const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const folder = args.find((a) => !a.startsWith("--") && a !== opt("--email")) ?? "data/garmin-watch";
const apply = flag("--apply");
const email = (opt("--email") ?? process.env.ADMIN_EMAIL ?? "").toLowerCase();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key || !email) throw new Error("Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and ADMIN_EMAIL (or --email) in .env.local");

// 1. read every .fit under the folder
const files: string[] = [];
const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (/\.fit$/i.test(f)) files.push(p); } };
try { walk(folder); } catch { console.log(`No folder ${folder}. Copy the watch's GARMIN/Activity files there (or pass a folder path).`); process.exit(1); }
const acts: WatchActivity[] = [];
const unreadable: string[] = [];
for (const f of files) { try { acts.push(...readActivityFit(new Uint8Array(readFileSync(f)), f.split("/").pop()!)); } catch { unreadable.push(f); } }

// 2. what Cairn already has
const sb = createClient(url, key, { auth: { persistSession: false } });
let uid: string | undefined;
for (let page = 1; !uid; page++) {
  const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
  if (error) throw error;
  uid = data.users.find((u) => u.email?.toLowerCase() === email)?.id;
  if (data.users.length < 200) break;
}
if (!uid) throw new Error(`No Cairn user ${email}`);
const must = <T,>(r: { data: T | null; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data as T; };
const log = must(await sb.from("log_entries").select("*").eq("user_id", uid).limit(10000));
const workouts = must(await sb.from("workouts").select("id, name, owner_id").or(`owner_id.is.null,owner_id.eq.${uid}`));
const activities = must(await sb.from("activities").select("id, external_id, date, name, seconds, log_entry_id, avg_hr, max_hr, calories, meters, ascent_m, descent_m, runs, max_speed").eq("user_id", uid).limit(20000));

// 3. match and report: only what's new, unless --all
const steps = reconcile(acts, { log: log as never, workouts: workouts as never, activities: activities as never, uid });
const by = (s: ImportStep["status"]) => steps.filter((x) => x.status === s);
const known = new Set(activities.map((a: { external_id: string }) => a.external_id));
const fresh = (s: ImportStep) => !known.has(s.act.id); // watch-only ones from an earlier import aren't news either
const line = (s: ImportStep) => {
  const d = s.act.date ? new Date(s.act.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "?";
  const sum = watchSummary({ seconds: s.act.seconds, avg_hr: s.act.avgHr, max_hr: s.act.maxHr, calories: s.act.calories, meters: s.act.meters, ascent_m: s.act.ascentM, descent_m: s.act.descentM, runs: s.act.runs, max_speed: s.act.maxSpeed, sport: s.act.sport, sub_sport: s.act.subSport, name: s.act.profile ?? "" });
  return `  ${d.padEnd(12)} ${s.label.padEnd(26)} ${sum}`;
};
const section = (title: string, list: ImportStep[]) => { if (list.length) { console.log(`\n  ${title} (${list.length})`); for (const s of list) console.log("  " + line(s)); } };
const show = flag("--all") ? (s: ImportStep) => true : fresh;
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
console.log(`Read ${plural(acts.length, "watch activity", "watch activities")} from ${plural(files.length, "file")} in ${folder}${unreadable.length ? ` (${unreadable.length} couldn't be read)` : ""}.`);
const already = by("already").length + by("watch-only").filter((s) => !fresh(s)).length;
console.log(`Skipping ${already} already in Cairn from earlier imports${flag("--all") ? "" : " (add --all to list them)"}.`);
// imported before the app kept ski runs / top speed: a re-run fills them in
type Row = { external_id: string; runs: number | null; max_speed: number | null; descent_m: number | null };
const prior = new Map((activities as Row[]).map((a) => [a.external_id, a]));
const filled = steps.filter((s) => { const p = prior.get(s.act.id); return !!p && ((s.act.runs != null && p.runs == null) || (s.act.maxSpeed != null && p.max_speed == null) || (s.act.descentM != null && p.descent_m == null)); });
const pair = by("link"), add = by("new"), solo = by("watch-only").filter(fresh);
const todo = [...steps.filter((s) => s.status !== "already" && fresh(s) || s.status === "new" || s.status === "link"), ...filled];
if (!todo.length) { console.log("\nNothing new on the watch. You're up to date."); process.exit(0); }
console.log(`\nFound ${pair.length + add.length + solo.length} on the watch to bring into Cairn:`);
section("Pair with a session you logged that day - adds the watch's time / HR / calories", pair);
section("Not logged in Cairn - will be logged as new sessions", add);
section("Gym sessions with nothing logged that day - kept as watch-only (History still counts them)", solo);
section("Imported before - will get ski runs / descent / top speed", filled);
if (flag("--all")) section("Already in Cairn", [...by("already"), ...by("watch-only").filter((s) => !fresh(s))]);
if (!apply) { console.log(`\nDry run - nothing saved yet. Run npm run garmin:import -- --apply to save these.`); process.exit(0); }

// 4. save
const r = await saveImport(sb, uid, steps);
const did = [r.linked && `paired ${plural(r.linked, "session")} with the watch`, r.logged && `logged ${plural(r.logged, "new session")}`, solo.length && `kept ${solo.length} watch-only`, filled.length && `filled ski details on ${filled.length}`].filter(Boolean);
console.log(`\nDone: ${did.join(", ") || "updated the watch details"}. Open Cairn and pull down to refresh: the plan catches up by itself.`);
