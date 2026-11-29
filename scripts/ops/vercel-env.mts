// Vercel environment variables from the terminal.
//   npx tsx scripts/ops/vercel-env.mts list
//   npx tsx scripts/ops/vercel-env.mts set NEXT_PUBLIC_SIGNUPS_OPEN 1        (production + preview)
//   npx tsx scripts/ops/vercel-env.mts remove NEXT_PUBLIC_SIGNUPS_OPEN
// NEXT_PUBLIC_* values are baked in at build time: after changing one, push to main (Vercel redeploys).
import { need, vercelApi } from "./env.mts";

const [cmd, key, value] = process.argv.slice(2);
const project = need("VERCEL_PROJECT", "The project name or id (Vercel -> project -> Settings -> General).");

if (cmd === "list") {
  const r = (await vercelApi(`/v9/projects/${project}/env`)) as { envs?: { key: string; target: string[]; type: string }[] };
  for (const e of r.envs ?? []) console.log(e.key.padEnd(36), e.type.padEnd(10), (e.target ?? []).join(","));
} else if (cmd === "set" && key && value !== undefined) {
  const secret = !key.startsWith("NEXT_PUBLIC_");
  await vercelApi(`/v10/projects/${project}/env?upsert=true`, { method: "POST", body: JSON.stringify({ key, value, type: secret ? "encrypted" : "plain", target: ["production", "preview"] }) });
  console.log(`Set ${key} (production + preview).${secret ? "" : " Push to main to redeploy so it takes effect."}`);
} else if (cmd === "remove" && key) {
  const r = (await vercelApi(`/v9/projects/${project}/env`)) as { envs?: { id: string; key: string }[] };
  const hit = (r.envs ?? []).filter((e) => e.key === key);
  for (const e of hit) await vercelApi(`/v9/projects/${project}/env/${e.id}`, { method: "DELETE" });
  console.log(hit.length ? `Removed ${key}.` : `${key} not found.`);
} else console.log("Usage: list | set KEY VALUE | remove KEY");
