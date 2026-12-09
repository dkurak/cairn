// Server only: what the admin's People pages can read (service role, after `adminOnly`).
// Training only, on purpose: plan, workouts, what was logged with feel and vert, and when someone was here.
// Never pain, fatigue, weight, log notes, profile details or coach chats. The Profile page tells people this
// ("What's shared"): change both together.
import { NextResponse } from "next/server";
import { createClient } from "./supabase/server";
import { createAdminClient } from "./supabase/admin";
import { dayStrip, scoresFor, statusOf, weekStreak, type BoardPerson } from "./board";
import { positionLabel, programPosition } from "./programs";
import { activePlan, addDays, doneMap, itemWorkoutIds, planCatchUp, sortedLog } from "./rules";
import { allSessions, type Sess } from "./stats";
import type { AppData, Feel, LogEntry, Plan, PlanState, Program, Workout } from "./types";

export type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
type AuthUser = { id: string; email?: string; created_at: string; last_sign_in_at?: string };
type Row = Record<string, unknown>;

export async function adminOnly() {
  const sb = await createClient();
  const { data: claims } = await sb.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return { error: NextResponse.json({ error: "Sign in first" }, { status: 401 }) };
  const { data: me } = await sb.from("profiles").select("role").eq("id", uid).single();
  if (me?.role !== "admin") return { error: NextResponse.json({ error: "Admins only" }, { status: 403 }) };
  const admin = createAdminClient();
  if (!admin) return { error: NextResponse.json({ error: "People needs SUPABASE_SERVICE_ROLE_KEY on the server (Vercel env vars)." }, { status: 500 }) };
  return { admin };
}

/** The viewer's local day, from ?today= (the server runs on UTC). */
export const dayParam = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : new Date().toISOString().slice(0, 10));

export async function allUsers(admin: Admin): Promise<AuthUser[]> {
  const users: AuthUser[] = [];
  for (let page = 1; page < 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < 200) break;
  }
  return users;
}

/** Every row, past the API's 1000-row cap. */
async function every<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

const LOG_COLS = "id, user_id, date, kind, workout_id, what, feel, vert_ft, created_at";
type NamedWorkout = Pick<Workout, "id" | "name" | "owner_id">;
type WatchRow = { id: string; user_id: string; date: string; name: string; log_entry_id: string | null };

async function facts(admin: Admin, ids: string[], today: string) {
  const since = addDays(today, -400);
  const [log, workouts] = await Promise.all([
    every<LogEntry>((a, b) => admin.from("log_entries").select(LOG_COLS).in("user_id", ids).gte("date", since).order("id").range(a, b)),
    every<NamedWorkout>((a, b) => admin.from("workouts").select("id, name, owner_id").order("id").range(a, b)),
  ]);
  const watch = await every<WatchRow>((a, b) => admin.from("activities").select("id, user_id, date, name, log_entry_id").in("user_id", ids).eq("name", "Strength").gte("date", since).order("id").range(a, b)).catch(() => []); // 0010
  const visits = await every<{ user_id: string; day: string; last_at: string }>((a, b) => admin.from("visits").select("user_id, day, last_at").in("user_id", ids).gte("day", since).order("user_id").order("day").range(a, b)).catch(() => []); // 0018
  return { log, workouts, watch, visits };
}

function summarize(u: AuthUser, p: Row | undefined, f: Awaited<ReturnType<typeof facts>>, lastChat: string | null, today: string): { person: BoardPerson; sess: Sess[] } {
  const log = f.log.filter((e) => e.user_id === u.id);
  const workouts = f.workouts.filter((w) => w.owner_id === null || w.owner_id === u.id);
  const sess = allSessions({ log, workouts, activities: f.watch.filter((a) => a.user_id === u.id) } as unknown as AppData).filter((s) => s.date <= today);
  const visits = f.visits.filter((v) => v.user_id === u.id);
  // before 0018 (and for days from before it) signing in, talking to the coach and logging show someone was here
  const seen = [...visits.map((v) => v.last_at), u.last_sign_in_at, lastChat, ...log.map((e) => e.created_at)].filter((x): x is string => !!x).map((x) => +new Date(x));
  const last_active = seen.length ? new Date(Math.max(...seen)).toISOString() : null;
  const last = sess.reduce<Sess | null>((m, s) => (!m || s.date > m.date ? s : m), null);
  return {
    sess,
    person: {
      id: u.id, email: u.email ?? "", name: String(p?.display_name || u.email || "Someone"), role: String(p?.role ?? "member"), joined: u.created_at.slice(0, 10),
      // without migration 0015 there's no onboarded_at: count everyone as done
      intro_done: !(p && "onboarded_at" in p && p.onboarded_at === null),
      last_active, status: statusOf(last_active, Date.now()),
      last: last ? { what: last.what, date: last.date } : null,
      strip: dayStrip(new Set(sess.map((s) => s.date)), new Set(visits.map((v) => v.day)), today),
      streak: weekStreak(sess.map((s) => s.date), today),
      scores: scoresFor(sess, today),
    },
  };
}

/** When they last wrote to the coach: the time only, never the words. */
async function lastChatAt(admin: Admin, id: string): Promise<string | null> {
  const { data } = await admin.from("coach_messages").select("created_at").eq("user_id", id).eq("role", "user").order("created_at", { ascending: false }).limit(1).maybeSingle();
  return (data?.created_at as string | undefined) ?? null;
}

/** Everyone, most recently here first. */
export async function loadBoard(admin: Admin, today: string): Promise<BoardPerson[]> {
  const users = await allUsers(admin);
  const ids = users.map((u) => u.id);
  const [{ data: profiles, error }, f, chats] = await Promise.all([admin.from("profiles").select("*"), facts(admin, ids, today), Promise.all(ids.map((id) => lastChatAt(admin, id)))]);
  if (error) throw error;
  return users
    .map((u, i) => summarize(u, (profiles as Row[]).find((p) => p.id === u.id), f, chats[i], today).person)
    .sort((a, b) => (b.last_active ?? "").localeCompare(a.last_active ?? "") || a.name.localeCompare(b.name));
}

export type SharedWorkout = Pick<Workout, "id" | "name" | "category" | "owner_id" | "rundown" | "version"> & { description: Workout["description"] };
export type PersonView = {
  person: BoardPerson;
  coach_note: string;
  program: { title: string; position: string } | null;
  travel: boolean;
  plan: { key: string; day: string; title: string; kind: string; workout_ids: string[]; done: string | null }[];
  workouts: SharedWorkout[]; // the ones in the plan, plus their own
  log: { id: string; date: string; kind: string; what: string; feel: Feel | null; vert_ft: number | null }[]; // last 30 days, newest first
};

/** One person's training, read-only. Every field is picked by name so nothing personal rides along. */
export async function loadPerson(admin: Admin, id: string, today: string): Promise<PersonView | null> {
  const { data: found } = await admin.auth.admin.getUserById(id);
  if (!found?.user) return null;
  const [profile, f, chat, plans, state, programs, full] = await Promise.all([
    admin.from("profiles").select("*").eq("id", id).maybeSingle(),
    facts(admin, [id], today),
    lastChatAt(admin, id),
    admin.from("plans").select("*").eq("owner_id", id),
    admin.from("plan_state").select("*").eq("user_id", id).maybeSingle(),
    admin.from("programs").select("*").eq("user_id", id).eq("status", "active").limit(1),
    admin.from("workouts").select("*").or(`owner_id.is.null,owner_id.eq.${id}`).order("name"),
  ]);
  for (const r of [profile, plans, state, full]) if (r.error) throw r.error; // programs need 0007
  const { person } = summarize(found.user, profile.data as Row, f, chat, today);
  const workouts = (full.data ?? []) as Workout[];
  const data = { plans: (plans.data ?? []) as Plan[], state: state.data as PlanState, log: f.log, workouts };
  const plan = data.state ? activePlan(data) : undefined;
  // the app ticks off logged sessions when they open it; do the same here without saving anything
  const done = data.state ? { ...doneMap(data.state), ...(planCatchUp(data, today) ?? {}) } : {};
  const items = (plan?.items ?? []).map((it) => ({ key: it.key, day: it.day, title: it.title, kind: it.kind, workout_ids: itemWorkoutIds(it, workouts, f.log), done: done[it.key] ?? null }));
  const inPlan = new Set(items.flatMap((i) => i.workout_ids));
  const prog = (programs.data?.[0] ?? null) as Program | null;
  return {
    person,
    coach_note: String((profile.data as Row | null)?.coach_note ?? ""),
    program: prog ? { title: prog.title, position: positionLabel(prog, programPosition(prog, today)) } : null,
    travel: !!data.state?.travel,
    plan: items,
    workouts: workouts.filter((w) => w.owner_id === id || inPlan.has(w.id)).map((w) => ({
      id: w.id, name: w.name, category: w.category, owner_id: w.owner_id, rundown: w.rundown, version: w.version, description: w.description ?? null,
    })),
    log: sortedLog(f.log).filter((e) => e.date >= addDays(today, -29) && e.date <= today).map((e) => ({ id: e.id, date: e.date, kind: e.kind, what: e.what, feel: e.feel, vert_ft: e.vert_ft })),
  };
}
