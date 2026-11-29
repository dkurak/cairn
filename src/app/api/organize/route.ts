import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Sorts the coach Q&A that isn't in a topic yet into topics (existing ones first, new ones when nothing fits).
// A Q&A = one thing you said plus the coach's reply and any actions/cards that came with it.
export const maxDuration = 120;

const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
const anthropic = new Anthropic();
const BATCH = 60;

const SCHEMA = {
  type: "object",
  properties: {
    assignments: { type: "array", items: { type: "object", properties: { n: { type: "integer" }, topic: { type: "string" } }, required: ["n", "topic"], additionalProperties: false } },
    new_topics: { type: "array", items: { type: "object", properties: { title: { type: "string" }, summary: { type: "string" } }, required: ["title", "summary"], additionalProperties: false } },
  },
  required: ["assignments", "new_topics"],
  additionalProperties: false,
};

type Row = { id: string; role: "user" | "assistant" | "act"; content: string; proposal: unknown; created_at: string };

export async function POST() {
  const sb = await createClient();
  const { data: claims } = await sb.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Sign in first" }, { status: 401 });

  const [{ data: rows, error }, { data: topics }] = await Promise.all([
    sb.from("coach_messages").select("id, role, content, proposal, created_at").eq("user_id", userId).is("topic_id", null).order("created_at", { ascending: true }).limit(600),
    sb.from("coach_topics").select("id, title, summary").eq("user_id", userId),
  ]);
  if (error) return NextResponse.json({ error: /topic_id/.test(error.message) ? "Topics need a database update (migration 0012) first." : "Couldn't read the chat" }, { status: 400 });

  // group into turns: a user message starts one; replies, actions and cards follow it
  const turns: Row[][] = [];
  for (const r of (rows ?? []) as Row[]) {
    if (r.role === "user" || !turns.length) turns.push([r]); else turns[turns.length - 1].push(r);
  }
  const total = turns.length;
  if (!total) return NextResponse.json({ organized: 0, remaining: 0, created: 0 });
  const batch = turns.slice(0, BATCH);

  const text = batch.map((t, i) => {
    const q = t.filter((r) => r.role === "user").map((r) => r.content).join(" ").slice(0, 350);
    const a = t.filter((r) => r.role === "assistant" && r.content).map((r) => r.content).join(" ").slice(0, 500);
    const acts = t.filter((r) => r.role === "act").map((r) => r.content).join("; ").slice(0, 200);
    const cards = t.filter((r) => r.proposal).length;
    return `#${i + 1}\nQ: ${q}\nA: ${a}${acts ? `\nActions: ${acts}` : ""}${cards ? `\n(${cards} plan/workout card${cards === 1 ? "" : "s"})` : ""}`;
  }).join("\n\n");
  const existing = (topics ?? []).map((t) => `- ${t.title}${t.summary ? `: ${t.summary}` : ""}`).join("\n") || "(none yet)";

  let out: { assignments: { n: number; topic: string }[]; new_topics: { title: string; summary: string }[] };
  try {
    const res = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 4000,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: `You file a person's workout-coach Q&As into topics, like tidying a notebook. Each numbered item is one Q&A from a stream-of-thought chat.
Rules: put every item in exactly one topic. Reuse an existing topic (use its exact title) whenever it fits; make a new topic only when nothing fits, with a short plain title (2-5 words, e.g. "Right hip flexor", "Jan 18 Irwin prep", "Travel workouts", "Logging and check-ins") and a one-sentence summary. Prefer fewer, broader topics over many tiny ones. Quick logging/check-in exchanges ("did TRV2, pain 1") belong in one "Logging and check-ins" topic. Use "-" never em dashes. List every new topic you used in new_topics.`,
      messages: [{ role: "user", content: `Existing topics:\n${existing}\n\nQ&As to file:\n\n${text}` }],
    });
    if (res.stop_reason === "refusal") throw new Error("refused");
    out = JSON.parse(res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""));
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ error: "Busy - try again in a minute." }, { status: 429 });
    console.error("organize failed", e);
    return NextResponse.json({ error: "Couldn't organize right now. Try again." }, { status: 502 });
  }

  // topic title -> id (existing, then create the new ones)
  const byTitle = new Map((topics ?? []).map((t) => [t.title.trim().toLowerCase(), t.id as string]));
  let created = 0;
  for (const nt of out.new_topics ?? []) {
    const key = nt.title.trim().toLowerCase();
    if (!key || byTitle.has(key)) continue;
    const { data: row, error: e } = await sb.from("coach_topics").insert({ user_id: userId, title: nt.title.trim().slice(0, 80), summary: (nt.summary ?? "").slice(0, 300) }).select("id").single();
    if (!e && row) { byTitle.set(key, row.id); created++; }
  }
  let organized = 0;
  const touched = new Set<string>();
  for (const a of out.assignments ?? []) {
    const turn = batch[a.n - 1];
    let id = byTitle.get((a.topic ?? "").trim().toLowerCase());
    if (!turn) continue;
    if (!id) { // the model used a title it didn't declare: make it
      const { data: row } = await sb.from("coach_topics").insert({ user_id: userId, title: (a.topic || "Other").trim().slice(0, 80) }).select("id").single();
      if (!row) continue;
      id = row.id as string; byTitle.set((a.topic || "Other").trim().toLowerCase(), id); created++;
    }
    const { error: ue } = await sb.from("coach_messages").update({ topic_id: id }).in("id", turn.map((r) => r.id));
    if (!ue) { organized++; touched.add(id); }
  }
  if (touched.size) await sb.from("coach_topics").update({ updated_at: new Date().toISOString() }).in("id", [...touched]);
  return NextResponse.json({ organized, remaining: total - organized, created });
}
