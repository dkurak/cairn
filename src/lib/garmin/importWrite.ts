// Save an import plan from reconcile(): log what wasn't logged, fill a tour's missing vert, and keep every watch
// activity (linked to its log entry). Works with the app's client (RLS) or a service client (scripts).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ImportStep } from "./reconcile";

export async function saveImport(sb: SupabaseClient, uid: string, steps: ImportStep[]) {
  const fresh = steps.filter((s): s is Extract<ImportStep, { status: "new" }> => s.status === "new");
  const ids = new Map<string, string>();
  for (let i = 0; i < fresh.length; i += 100) {
    const chunk = fresh.slice(i, i + 100);
    const { data, error } = await sb.from("log_entries")
      .insert(chunk.map((s, k) => ({ user_id: uid, ...s.entry, created_at: new Date(Date.parse(s.act.startedAt ?? s.entry.date + "T12:00:00Z") + k).toISOString() })))
      .select("id");
    if (error) throw error;
    data!.forEach((r: { id: string }, k: number) => ids.set(chunk[k].act.id, r.id));
  }
  for (const s of steps) if (s.status === "link" && s.patch) {
    const { error } = await sb.from("log_entries").update(s.patch).eq("id", s.entryId);
    if (error) throw error;
  }
  // every activity is written, earlier imports too, so a re-run fills fields added later (ski runs, top speed)
  const rows = steps.filter((s) => s.act.date || s.act.startedAt).map((s) => ({
    user_id: uid, source: "garmin", external_id: s.act.id, date: s.act.date ?? s.act.startedAt!.slice(0, 10), started_at: s.act.startedAt,
    sport: s.act.sport, sub_sport: s.act.subSport, name: s.act.profile ?? s.act.workout ?? "", seconds: s.act.seconds != null ? Math.round(s.act.seconds) : null,
    meters: s.act.meters, ascent_m: s.act.ascentM, descent_m: s.act.descentM, avg_hr: s.act.avgHr, max_hr: s.act.maxHr, calories: s.act.calories,
    runs: s.act.runs, max_speed: s.act.maxSpeed,
    log_entry_id: s.status === "new" ? ids.get(s.act.id) ?? null : s.status === "link" || s.status === "already" ? s.entryId : null,
  }));
  for (let i = 0; i < rows.length; i += 100) {
    const { error } = await sb.from("activities").upsert(rows.slice(i, i + 100), { onConflict: "user_id,source,external_id" });
    if (error) throw error;
  }
  return { logged: fresh.length, linked: steps.filter((s) => s.status === "link").length, saved: rows.length };
}
