// Shared by the ops scripts: read .env.local (and the real environment, for CI) and call the Supabase / Vercel APIs.
import { existsSync, readFileSync } from "node:fs";

const file = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
const local = Object.fromEntries(file.split("\n").filter((l) => l.includes("=") && !l.trim().startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]));
export const env = (k: string) => process.env[k] ?? local[k] ?? "";
export function need(k: string, hint: string) {
  const v = env(k);
  if (!v) { console.error(`Missing ${k}. ${hint}`); process.exit(1); }
  return v;
}

export const projectRef = () => {
  const explicit = env("SUPABASE_PROJECT_REF");
  if (explicit) return explicit;
  return new URL(need("NEXT_PUBLIC_SUPABASE_URL", "It is in .env.local already.")).hostname.split(".")[0];
};

/** Supabase Management API (needs a personal access token: supabase.com/dashboard/account/tokens). */
export async function supabaseApi(path: string, init: RequestInit = {}) {
  const token = need("SUPABASE_ACCESS_TOKEN", "Create one at https://supabase.com/dashboard/account/tokens and put it in .env.local (never commit it).");
  const res = await fetch(`https://api.supabase.com/v1${path}`, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers ?? {}) } });
  const text = await res.text();
  let body: unknown = text;
  try { body = JSON.parse(text); } catch { /* keep text */ }
  if (!res.ok) throw new Error(`Supabase API ${res.status}: ${typeof body === "string" ? body : JSON.stringify(body)}`);
  return body;
}
export const sql = (query: string) => supabaseApi(`/projects/${projectRef()}/database/query`, { method: "POST", body: JSON.stringify({ query }) }) as Promise<Record<string, unknown>[]>;

/** Vercel REST API (needs a token: vercel.com/account/tokens). */
export async function vercelApi(path: string, init: RequestInit = {}) {
  const token = need("VERCEL_TOKEN", "Create one at https://vercel.com/account/tokens and put it in .env.local (never commit it).");
  const team = env("VERCEL_TEAM_ID");
  const url = `https://api.vercel.com${path}${team ? `${path.includes("?") ? "&" : "?"}teamId=${team}` : ""}`;
  const res = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Vercel API ${res.status}: ${JSON.stringify(body)}`);
  return body as Record<string, unknown>;
}
