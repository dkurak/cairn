// "Find a workout" for guests: three quick questions, then the best matches from the shared library. No account, no AI.
import type { Workout } from "./types";

export type Focus = "strength" | "easy" | "ski" | "surf" | "travel" | "circuit";
export type Time = "short" | "medium" | "long";
export type Gear = "none" | "weights";
export type Need = { focus: Focus; time: Time; gear: Gear };

export const FOCUS: { key: Focus; label: string; cats: string[]; blurb: string }[] = [
  { key: "strength", label: "Get stronger", cats: ["STR"], blurb: "Heavy-ish lifting: squat, hinge, press" },
  { key: "easy", label: "An easy day", cats: ["EZ"], blurb: "Light and short, to keep moving" },
  { key: "ski", label: "Ski or hip prep", cats: ["SKI"], blurb: "Legs, hips and mobility for the mountains" },
  { key: "surf", label: "Surf prep", cats: ["SURF"], blurb: "Paddle and pop-up conditioning" },
  { key: "travel", label: "In a hotel room", cats: ["TRV"], blurb: "Bodyweight, no gym needed" },
  { key: "circuit", label: "A circuit", cats: ["CC"], blurb: "Combos that keep your heart rate up" },
];
export const TIME: { key: Time; label: string; max: number; min: number }[] = [
  { key: "short", label: "Under 20 min", min: 0, max: 6 },
  { key: "medium", label: "30-45 min", min: 7, max: 10 },
  { key: "long", label: "An hour or more", min: 11, max: 99 },
];

const WEIGHTS = /\d+\s?lb|barbell|dumbbell|kettlebell|band|bench|rack|rings|sled|bar\b/i;
export const exerciseCount = (w: Workout) => (w.rundown ?? []).reduce((a, b) => a + b.rows.length, 0);
export const needsGear = (w: Workout) => (w.rundown ?? []).some((b) => b.rows.some((r) => WEIGHTS.test(r.join(" "))));

export type Match = { w: Workout; score: number; why: string[] };

/** Best matches first: the focus counts most, then length, then whether it needs equipment. */
export function recommend(workouts: Workout[], need: Need, limit = 3): Match[] {
  const focus = FOCUS.find((f) => f.key === need.focus)!;
  const time = TIME.find((t) => t.key === need.time)!;
  return workouts
    .map((w) => {
      const n = exerciseCount(w), gear = needsGear(w);
      let score = 0;
      const why: string[] = [];
      if (focus.cats.includes(w.category)) { score += 6; why.push(focus.blurb); }
      if (n >= time.min && n <= time.max) { score += 3; why.push(`${n} exercises, about the right length`); }
      else score -= Math.min(3, Math.abs(n - (n < time.min ? time.min : time.max)) / 2);
      if (need.gear === "none") { if (!gear) { score += 2; why.push("no equipment"); } else score -= 3; }
      else if (gear) { score += 1; why.push("uses weights or gear"); }
      return { w, score, why };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || a.w.name.localeCompare(b.w.name))
    .slice(0, limit);
}
