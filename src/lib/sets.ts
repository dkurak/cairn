// Workout sets: the shared library is split into sets (a workout's collection, or its category when it has none),
// and each person picks the sets they use (profiles.library, null = all). Their own workouts and anything in their
// plans always show. The Library and the coach both read the library through `myWorkouts`.
import type { AppData, Profile, Workout } from "./types";

/** The set a workout belongs to. */
export const setOf = (w: Pick<Workout, "category" | "collection">) => (w.collection ?? "").trim() || w.category;

/** Every shared set with how many workouts it has, biggest first. */
export function sharedSets(workouts: Workout[]): { name: string; count: number }[] {
  const n = new Map<string, number>();
  for (const w of workouts) if (w.owner_id === null) n.set(setOf(w), (n.get(setOf(w)) ?? 0) + 1);
  return [...n].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Does this person use this shared set? No choice saved = every set. */
export const usesSet = (p: Pick<Profile, "library">, name: string) => !p.library || p.library.includes(name);

/** Has this person narrowed their sets? */
export const pickedSets = (p: Pick<Profile, "library">) => !!p.library;

/** The workouts this person works with: their own, the shared sets they use, and anything their plans name. */
export function myWorkouts(data: Pick<AppData, "workouts" | "plans" | "profile">): Workout[] {
  const inPlan = new Set(data.plans.flatMap((p) => p.items.flatMap((i) => i.workout_ids)));
  return data.workouts.filter((w) => w.owner_id !== null || usesSet(data.profile, setOf(w)) || inPlan.has(w.id));
}

/** Clean a list of set names against what exists (case-insensitive). Empty or every set = null (all). */
export function normalizeSets(names: unknown, workouts: Workout[]): string[] | null {
  const all = sharedSets(workouts).map((s) => s.name);
  const picked = (Array.isArray(names) ? names : []).map((x) => all.find((a) => a.toLowerCase() === String(x).trim().toLowerCase())).filter((x): x is string => !!x);
  const uniq = [...new Set(picked)];
  return !uniq.length || uniq.length === all.length ? null : uniq;
}

/** Has this person done the coach's intro interview? Without migration 0015 (undefined) everyone counts as done. */
export const needsIntro = (p: Pick<Profile, "onboarded_at">) => p.onboarded_at === null;
