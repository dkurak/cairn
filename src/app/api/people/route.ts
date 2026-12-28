import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { withUserTz } from "@/lib/requestTz";
import { addDays, todayISO } from "@/lib/rules";
import { progressOf, type PersonFacts, type Progress } from "@/lib/people";

// People (admin only). Sign-ups stay closed: the admin adds someone here and gets a one-time sign-in link to send them.
//   GET                                       -> everyone: name, email, joined, intro done, last log, and progress
//                                                (how far through Cairn: dates and counts only, never coach chats or notes)
//   POST { action: "invite", name, email, note } -> creates the account (or finds it), saves the note for the coach, returns a link
//   POST { action: "link", id }                  -> a fresh sign-in link for someone already here
//   POST { action: "note", id, note }            -> change the note the coach reads

type Person = { id: string; name: string; email: string; role: string; joined: string; intro_done: boolean; last_log: string | null; progress: Progress };

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

async function adminOnly() {
  const sb = await createClient();
  const { data: claims } = await sb.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return { error: NextResponse.json({ error: "Sign in first" }, { status: 401 }) };
  const { data: me } = await sb.from("profiles").select("role").eq("id", uid).single();
  if (me?.role !== "admin") return { error: NextResponse.json({ error: "Admins only" }, { status: 403 }) };
  const admin = createAdminClient();
  if (!admin) return { error: NextResponse.json({ error: "Adding people needs SUPABASE_SERVICE_ROLE_KEY on the server (Vercel env vars)." }, { status: 500 }) };
  return { admin };
}

/** A sign-in link that works on any device (the callback verifies the token): good once, until it expires (Supabase's email link expiry, 1 hour by default). */
async function signInLink(admin: Admin, email: string, origin: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data?.properties?.hashed_token) throw new Error(error?.message ?? "Couldn't make a sign-in link");
  return `${origin}/auth/callback?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=magiclink&next=/`;
}

async function allUsers(admin: Admin) {
  const users: { id: string; email?: string; created_at: string; last_sign_in_at?: string | null }[] = [];
  for (let page = 1; page < 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < 200) break;
  }
  return users;
}

/** All rows of a query, a page at a time (Supabase returns at most 1,000 per request). A missing table or column
 *  (migration not applied) reads as none. */
type Ranged = { range: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }> };
async function rows<T>(q: () => Ranged): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 100000; from += 1000) {
    const { data, error } = await q().range(from, from + 999);
    if (error) { console.warn("people: skipped a table", error); return out; }
    const page = (data ?? []) as T[];
    out.push(...page);
    if (page.length < 1000) break;
  }
  return out;
}

/** Everything progress needs, in one query per table. Only ids, dates, kinds and counts: no message text, notes or pain. */
async function factsByUser(admin: Admin, since: string) {
  const [logs, msgs, programs, plans, seen] = await Promise.all([
    rows<{ user_id: string; date: string; kind: string }>(() => admin.from("log_entries").select("user_id, date, kind").order("id")),
    rows<{ user_id: string; created_at: string }>(() => admin.from("coach_messages").select("user_id, created_at").eq("role", "user").order("id")),
    rows<{ user_id: string; status: string }>(() => admin.from("programs").select("user_id, status").order("id")),
    rows<{ owner_id: string; items: unknown[] | null }>(() => admin.from("plans").select("owner_id, items").eq("kind", "home").order("id")),
    rows<{ user_id: string; at: string }>(() => admin.from("usage_events").select("user_id, at").eq("kind", "view").gte("at", since).order("id")),
  ]);
  return (uid: string, profile: Record<string, unknown> | undefined, u: { created_at: string; last_sign_in_at?: string | null }): PersonFacts => {
    const mine = msgs.filter((m) => m.user_id === uid).map((m) => m.created_at).sort();
    const progs = programs.filter((p) => p.user_id === uid);
    const intro = profile?.intro && typeof profile.intro === "object" ? Object.keys(profile.intro as object).length : 0;
    return {
      joined: u.created_at.slice(0, 10),
      last_sign_in: u.last_sign_in_at ?? null,
      // without migration 0015 there's no onboarded_at: count everyone as done
      intro_done: !(profile && "onboarded_at" in profile && profile.onboarded_at === null),
      intro_started: intro > 0 || mine.length > 0,
      coach_msgs: mine.length,
      last_coach: mine[mine.length - 1] ?? null,
      program: progs.some((p) => p.status === "active") ? "active" : progs.length ? "saved" : null,
      plan_items: Math.max(0, ...plans.filter((p) => p.owner_id === uid).map((p) => (Array.isArray(p.items) ? p.items.length : 0))),
      sessions: logs.filter((l) => l.user_id === uid && l.kind !== "hip_check" && l.kind !== "rest").map((l) => l.date),
      checks: logs.filter((l) => l.user_id === uid && l.kind === "hip_check").map((l) => l.date),
      seen: seen.filter((e) => e.user_id === uid).map((e) => e.at.slice(0, 10)),
    };
  };
}

export const GET = () => withUserTz(async () => {
  const a = await adminOnly();
  if (a.error) return a.error;
  try {
    const today = todayISO();
    const users = await allUsers(a.admin);
    const { data: profiles } = await a.admin.from("profiles").select("*");
    const facts = await factsByUser(a.admin, addDays(today, -30));
    const people: Person[] = [];
    for (const u of users) {
      const p = (profiles ?? []).find((x: { id: string }) => x.id === u.id) as Record<string, unknown> | undefined;
      const f = facts(u.id, p, u);
      const sessions = [...f.sessions].sort();
      people.push({
        id: u.id, email: u.email ?? "", name: String(p?.display_name ?? u.email ?? ""), role: String(p?.role ?? "member"), joined: f.joined,
        intro_done: f.intro_done, last_log: sessions[sessions.length - 1] ?? null, progress: progressOf(f, today),
      });
    }
    people.sort((x, y) => (x.role === "admin" ? -1 : y.role === "admin" ? 1 : x.joined.localeCompare(y.joined)));
    return NextResponse.json({ today, people, notes: Object.fromEntries((profiles ?? []).map((p: Record<string, unknown>) => [p.id, String(p.coach_note ?? "")])) });
  } catch (e) {
    console.error("people list failed", e);
    return NextResponse.json({ error: "Couldn't load people." }, { status: 500 });
  }
});

export async function POST(req: NextRequest) {
  const a = await adminOnly();
  if (a.error) return a.error;
  const admin = a.admin;
  const origin = req.nextUrl.origin;
  const body = (await req.json().catch(() => null)) as { action?: string; name?: string; email?: string; note?: string; id?: string } | null;
  try {
    if (body?.action === "invite") {
      const email = String(body.email ?? "").trim().toLowerCase();
      const name = String(body.name ?? "").trim().slice(0, 60);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "That email doesn't look right." }, { status: 400 });
      let user = (await allUsers(admin)).find((u) => u.email?.toLowerCase() === email);
      const existed = !!user;
      if (!user) {
        // confirmed straight away: the admin vouches for them. The signup trigger (0013) makes their profile, an empty plan and the travel set.
        const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { display_name: name } });
        if (error || !data.user) throw new Error(error?.message ?? "Couldn't create the account");
        user = data.user;
      }
      const note = String(body.note ?? "").trim().slice(0, 1000);
      if (note) await admin.from("profiles").update({ coach_note: note }).eq("id", user.id); // ignored without 0015
      if (name && !existed) await admin.from("profiles").update({ display_name: name }).eq("id", user.id);
      return NextResponse.json({ id: user.id, existed, link: await signInLink(admin, email, origin) });
    }
    if (body?.action === "link" && body.id) {
      const { data, error } = await admin.auth.admin.getUserById(body.id);
      if (error || !data.user?.email) return NextResponse.json({ error: "Couldn't find them." }, { status: 404 });
      return NextResponse.json({ link: await signInLink(admin, data.user.email, origin) });
    }
    if (body?.action === "note" && body.id) {
      const { error } = await admin.from("profiles").update({ coach_note: String(body.note ?? "").trim().slice(0, 1000) }).eq("id", body.id);
      if (error) return NextResponse.json({ error: /coach_note/.test(error.message) ? "This needs a database update (migration 0015) first." : error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  } catch (e) {
    console.error("people action failed", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 500 });
  }
}
