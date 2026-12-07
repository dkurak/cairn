"use client";
// Quick descriptions: every workout shows a one-liner under its name, a short "about" a tap away, and a how-to cue
// under any exercise you tap. They come from /api/describe, written once per workout version and saved on the
// workout. Workouts shown at the same time are asked for together (a few per request).
import { useEffect, useSyncExternalStore } from "react";
import type { Workout, WorkoutDescription } from "@/lib/types";

const fresh = new Map<string, WorkoutDescription>(); // written this session, before the next reload brings them in
const asked = new Set<string>(); // once per workout version per session, even if it failed
const queue = new Set<string>();
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let tick = 0;
const notify = () => { tick++; subs.forEach((f) => f()); };

/** Missing or describes an older version. Without migration 0016 (undefined) there's nothing to ask for. */
const stale = (w: Workout) => w.description_version !== undefined && w.description_version !== w.version && !!w.rundown?.some((b) => b.rows.length);

function flush() {
  timer = null;
  const ids = [...queue];
  queue.clear();
  for (let i = 0; i < ids.length; i += 6) {
    const chunk = ids.slice(i, i + 6);
    void fetch("/api/describe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: chunk }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { descriptions?: Record<string, WorkoutDescription> } | null) => {
        for (const [id, d] of Object.entries(j?.descriptions ?? {})) fresh.set(id, d);
        notify();
      })
      .catch(() => {});
  }
}

function want(ws: (Workout | undefined)[]) {
  for (const w of ws) {
    if (!w || !stale(w)) continue;
    const key = `${w.id}@${w.version}`;
    if (asked.has(key)) continue;
    asked.add(key);
    queue.add(w.id);
  }
  if (queue.size && !timer) timer = setTimeout(flush, 60);
}

/** Ask for descriptions of the workouts on screen (call once per list). */
export function useDescribe(ws: (Workout | undefined)[]) {
  const key = ws.map((w) => (w ? `${w.id}@${w.version}@${w.description_version}` : "")).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => want(ws), [key]);
}

/** The best description we have for this workout (a fresh one written this session wins over an older saved one). */
export function useDescription(w: Workout | undefined): WorkoutDescription | null {
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => tick, () => 0);
  useDescribe([w]);
  if (!w) return null;
  return (w.description_version === w.version ? w.description : fresh.get(w.id) ?? w.description) ?? null;
}
