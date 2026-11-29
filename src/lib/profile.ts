// The personal side of a profile: age from the birthday, height, weight and target, and the line the coach reads.
import type { Profile, WeightEntry } from "./types";

/** Whole years on `today` (both yyyy-mm-dd). */
export function ageOn(birth: string | null | undefined, today: string): number | null {
  if (!birth) return null;
  const [by, bm, bd] = birth.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  if (!by || !ty) return null;
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

/** 69 -> 5'9" */
export const heightLabel = (inches: number | null | undefined) => (inches ? `${Math.floor(inches / 12)}'${Math.round(inches % 12)}"` : "");

/** The newest weight (list is newest first). */
export const latestWeight = (weights: WeightEntry[]) => weights[0] ?? null;

/** How far from the target: "5 lb to lose" / "at target". */
export function toTarget(weight: number | null | undefined, target: number | null | undefined): string {
  if (!weight || !target) return "";
  const d = Math.round((weight - target) * 10) / 10;
  return Math.abs(d) < 0.5 ? "at target" : d > 0 ? `${d} lb above target` : `${-d} lb below target`;
}

/** One line for the coach: who they are, so suggestions fit. Empty when nothing is filled in. */
export function profileLine(p: Profile, weights: WeightEntry[], today: string): string {
  const bits: string[] = [];
  const age = ageOn(p.birth_date, today);
  if (age != null) bits.push(`age ${age}`);
  if (p.height_in) bits.push(`${heightLabel(p.height_in)} tall`);
  const w = latestWeight(weights);
  if (w) {
    const trend = weights.length > 1 ? weights.find((x) => x.date <= shift(today, -28)) : undefined;
    bits.push(`${w.weight_lb} lb (${w.date})${trend ? `, was ${trend.weight_lb} lb a month ago` : ""}`);
  }
  if (p.target_weight_lb) bits.push(`target weight ${p.target_weight_lb} lb${w ? ` (${toTarget(w.weight_lb, p.target_weight_lb)})` : ""}`);
  const interests = (p.interests ?? "").trim();
  return bits.length || interests ? `About them: ${bits.join(", ")}${bits.length && interests ? ". " : ""}${interests ? `Interests: ${interests}` : ""}.` : "";
}

function shift(iso: string, days: number) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
