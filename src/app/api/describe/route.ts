import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { RundownBlock, WorkoutDescription } from "@/lib/types";

// Quick descriptions (migration 0016). The app asks for the workouts on screen whose description is missing or
// describes an older version; this writes them in one call and saves them on the workout, so it happens once per
// version for everyone. POST { ids: string[] } -> { descriptions: { [id]: WorkoutDescription } }
export const maxDuration = 120;

const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
const anthropic = new Anthropic();
const MAX = 6;

const SCHEMA = {
  type: "object",
  properties: {
    workouts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          short: { type: "string", description: "One line, at most ~70 characters: the focus, rough length and effort, e.g. 'Hip strength + core - ~35 min, steady'" },
          about: { type: "string", description: "2-3 short sentences: what it trains and why, roughly how long, how hard it feels, when it fits best" },
          exercises: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string", description: "The exercise name exactly as written in the rundown" },
                cue: { type: "string", description: "How to do it in one short line (setup + the key form point), at most ~110 characters" },
              },
              required: ["name", "cue"],
              additionalProperties: false,
            },
          },
        },
        required: ["id", "short", "about", "exercises"],
        additionalProperties: false,
      },
    },
  },
  required: ["workouts"],
  additionalProperties: false,
};

type Row = { id: string; name: string; category: string; owner_id: string | null; rundown: RundownBlock[] | null; notes: string; version: number; description_version: number | null };

const asText = (w: Row) =>
  `### id ${w.id}: ${w.name} (${w.category})\n${w.notes ? `notes: ${w.notes}\n` : ""}` +
  (w.rundown ?? []).map((b) => `[${b.label ?? "list"}]\n` + b.rows.map((r) => `- ${r[0]} | ${r[1]}${r[2] ? ` | ${r[2]}` : ""}`).join("\n")).join("\n");

export async function POST(req: Request) {
  const sb = await createClient();
  const { data: claims } = await sb.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = (Array.isArray(body?.ids) ? body.ids : []).map(String).slice(0, MAX);
  if (!ids.length) return NextResponse.json({ descriptions: {} });

  // the person's own client: RLS decides which of these they can see
  const { data, error } = await sb.from("workouts").select("id, name, category, owner_id, rundown, notes, version, description_version").in("id", ids);
  if (error) return NextResponse.json({ error: /description/.test(error.message) ? "Descriptions need a database update (migration 0016)." : error.message }, { status: 500 });
  const todo = (data as Row[]).filter((w) => w.description_version !== w.version && (w.rundown ?? []).some((b) => b.rows.length));
  if (!todo.length) return NextResponse.json({ descriptions: {} });

  try {
    const res = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: `You write the quick descriptions in a workout app people read on their phone between sets. Plain, casual, specific to the rundown. Use "-" never em dashes. Not a doctor.
Estimate the length from sets, reps, holds and rests (round to 5 min). Say how hard it feels in everyday words (easy, steady, spicy). "When it fits" is practical: a recovery day, before a ski day, a short-on-time day, a hotel room.
Notes often hold swaps for a sore area ("R hip >3/10: swap to dead bug"): mention that a swap exists if it matters, don't repeat it.
Give a cue for every distinct exercise in each rundown, with the name exactly as written.`,
      messages: [{ role: "user", content: `Describe these workouts (keep each id):\n\n${todo.map(asText).join("\n\n")}` }],
    });
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    const out = (JSON.parse(text) as { workouts: { id: string; short: string; about: string; exercises: { name: string; cue: string }[] }[] }).workouts;

    const write = createAdminClient() ?? sb; // shared workouts need the service key (a member can't write them)
    const descriptions: Record<string, WorkoutDescription> = {};
    for (const d of out) {
      const w = todo.find((x) => x.id === d.id);
      if (!w) continue;
      const desc: WorkoutDescription = {
        short: String(d.short).slice(0, 120),
        about: String(d.about).slice(0, 600),
        exercises: Object.fromEntries((d.exercises ?? []).map((e) => [String(e.name).slice(0, 80), String(e.cue).slice(0, 200)])),
      };
      // only if the workout hasn't moved on since we read it
      const { error: e2 } = await write.from("workouts").update({ description: desc, description_version: w.version }).eq("id", w.id).eq("version", w.version);
      if (e2) console.warn("describe: couldn't save", w.id, e2.message);
      descriptions[w.id] = desc;
    }
    return NextResponse.json({ descriptions });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ error: "Busy - try again in a minute." }, { status: 429 });
    console.error("describe failed", e);
    return NextResponse.json({ error: "Couldn't write descriptions right now." }, { status: 502 });
  }
}
