import { NextResponse, type NextRequest } from "next/server";
import { adminOnly, allUsers, dayParam, loadBoard, type Admin } from "@/lib/people";

// People (admin only). Sign-ups stay closed: the admin adds someone here and gets a one-time sign-in link to send them.
//   GET                                       -> ?today=: everyone, with when they were last here, their last 14 days and leaderboard numbers (lib/people.ts)
//   POST { action: "invite", name, email, note } -> creates the account (or finds it), saves the note for the coach, returns a link
//   POST { action: "link", id }                  -> a fresh sign-in link for someone already here
//   POST { action: "note", id, note }            -> change the note the coach reads

/** A sign-in link that works on any device (/auth/confirm verifies the token when they tap, so link previews don't use it up): good once, until it expires (Supabase's email link expiry, 1 hour by default). */
async function signInLink(admin: Admin, email: string, origin: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data?.properties?.hashed_token) throw new Error(error?.message ?? "Couldn't make a sign-in link");
  return `${origin}/auth/confirm?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=magiclink&invite=1&next=/`;
}

export async function GET(req: NextRequest) {
  const a = await adminOnly();
  if (a.error) return a.error;
  try {
    return NextResponse.json({ people: await loadBoard(a.admin, dayParam(req.nextUrl.searchParams.get("today"))) });
  } catch (e) {
    console.error("people list failed", e);
    return NextResponse.json({ error: "Couldn't load people." }, { status: 500 });
  }
}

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
