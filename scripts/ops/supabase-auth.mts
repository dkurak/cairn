// Supabase Auth settings from the terminal (no dashboard clicking).
//   npx tsx scripts/ops/supabase-auth.mts show
//   npx tsx scripts/ops/supabase-auth.mts signups on|off      "Allow new users to sign up"
//   npx tsx scripts/ops/supabase-auth.mts confirm on|off      require email confirmation (off = sign-up logs you straight in)
//   npx tsx scripts/ops/supabase-auth.mts urls <site-url>     site URL + redirect list (site, /**, localhost)
import { projectRef, supabaseApi } from "./env.mts";

const [cmd, arg] = process.argv.slice(2);
const path = `/projects/${projectRef()}/config/auth`;
const get = () => supabaseApi(path) as Promise<Record<string, unknown>>;
const patch = async (body: Record<string, unknown>) => { await supabaseApi(path, { method: "PATCH", body: JSON.stringify(body) }); console.log("Done:", JSON.stringify(body)); };

if (cmd === "show") {
  const c = await get();
  const pick = ["disable_signup", "mailer_autoconfirm", "site_url", "uri_allow_list", "password_min_length", "smtp_host", "external_google_enabled", "external_apple_enabled"];
  for (const k of pick) console.log(k.padEnd(26), c[k] ?? "-");
} else if (cmd === "signups" && (arg === "on" || arg === "off")) await patch({ disable_signup: arg === "off" });
else if (cmd === "confirm" && (arg === "on" || arg === "off")) await patch({ mailer_autoconfirm: arg === "off" });
else if (cmd === "urls" && arg) {
  const site = arg.replace(/\/$/, "");
  await patch({ site_url: site, uri_allow_list: [site, `${site}/**`, "http://localhost:3000/**"].join(",") });
} else console.log("Usage: show | signups on|off | confirm on|off | urls <site-url>");
