// Applies supabase/migrations/*.sql that haven't run yet, in order, and remembers them (public.cairn_migrations).
//   npx tsx scripts/ops/migrate.mts                    dry run: what is pending
//   npx tsx scripts/ops/migrate.mts --apply            run the pending ones
//   npx tsx scripts/ops/migrate.mts --baseline 0013    one time: record 0001..0013 as already applied (they were run by hand)
import { readdirSync, readFileSync } from "node:fs";
import { projectRef, sql } from "./env.mts";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const baseline = args.includes("--baseline") ? args[args.indexOf("--baseline") + 1] : null;
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
console.log(`Project ${projectRef()} - ${files.length} migration files`);

await sql(`create table if not exists public.cairn_migrations (name text primary key, applied_at timestamptz not null default now()); alter table public.cairn_migrations enable row level security;`);
const done = new Set((await sql(`select name from public.cairn_migrations`)).map((r) => String(r.name)));

if (baseline) {
  const upto = files.filter((f) => f.slice(0, 4) <= baseline.padStart(4, "0"));
  const todo = upto.filter((f) => !done.has(f));
  if (!todo.length) { console.log("Nothing to baseline."); process.exit(0); }
  await sql(`insert into public.cairn_migrations (name) values ${todo.map((f) => `(${q(f)})`).join(", ")} on conflict do nothing;`);
  console.log(`Marked as already applied: ${todo.join(", ")}`);
  process.exit(0);
}

const pending = files.filter((f) => !done.has(f));
if (!pending.length) { console.log("Up to date."); process.exit(0); }
console.log(`${apply ? "Applying" : "Pending (dry run - add --apply)"}: ${pending.join(", ")}`);
if (!apply) process.exit(0);
for (const f of pending) {
  const body = readFileSync(`supabase/migrations/${f}`, "utf8");
  try {
    await sql(`begin;\n${body}\n;\ninsert into public.cairn_migrations (name) values (${q(f)});\ncommit;`);
    console.log(`  ✓ ${f}`);
  } catch (e) {
    console.error(`  ✗ ${f}: ${e instanceof Error ? e.message : e}\nStopped. Nothing from this file was applied.`);
    process.exit(1);
  }
}
