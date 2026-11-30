// Trips: where you'll be, when, and what you'll have - so a program can bend around them.
import type { Trip } from "./types";
import { programWeeks, weekRange } from "./programs";
import type { Program } from "./types";

export const tripOn = (trips: Trip[], date: string) => trips.find((t) => date >= t.start_date && date <= t.end_date);
export const upcomingTrips = (trips: Trip[], today: string) => trips.filter((t) => t.end_date >= today).sort((a, b) => (a.start_date < b.start_date ? -1 : 1));
export const pastTrips = (trips: Trip[], today: string) => trips.filter((t) => t.end_date < today).sort((a, b) => (a.start_date < b.start_date ? 1 : -1));
export const gearLabel = (t: Trip) => (t.gear === "gym" ? "hotel gym" : "no gym") + (t.jog ? ", jogging" : "");

/** Which weeks of a program a trip touches (week numbers), so "adapt weeks 5-7" is exact. */
export function tripWeeks(p: Program, t: Trip): number[] {
  if (!p.start_date) return [];
  const total = programWeeks(p) ?? 12;
  const out: number[] = [];
  for (let w = 1; w <= total + 1; w++) {
    const r = weekRange(p, w);
    if (r && r.start <= t.end_date && r.end >= t.start_date) out.push(w);
  }
  return out;
}

/** One line per trip for the coach. */
export function tripsLine(trips: Trip[], today: string, program?: Program): string {
  const list = upcomingTrips(trips, today);
  if (!list.length) return "";
  return "Trips (travel plans; design the program weeks they touch around what they will have - no gym means no barbell lifts, and add the jogging they want):\n" +
    list.map((t) => {
      const wk = program ? tripWeeks(program, t) : [];
      return `- ${t.place || "Trip"} ${t.start_date} to ${t.end_date}: ${gearLabel(t)}${t.notes ? `; ${t.notes}` : ""}${wk.length ? `; touches program weeks ${wk[0]}${wk.length > 1 ? `-${wk[wk.length - 1]}` : ""}` : ""}`;
    }).join("\n");
}
