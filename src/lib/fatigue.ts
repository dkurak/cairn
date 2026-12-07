// Fatigue 0-10 (0 fresh, 7-10 wiped), one per day on the daily check-in (migration 0017). The numbers for the screens and the coach.
import type { DailyCheckin, PainArea } from "./types";
import { addDays } from "./rules";

export type FatiguePt = { date: string; fatigue: number };

/** Every day with a fatigue number, newest first. */
export const fatigueSeries = (checkins: DailyCheckin[]): FatiguePt[] =>
  checkins.filter((c) => c.fatigue != null).map((c) => ({ date: c.date, fatigue: c.fatigue as number })).sort((a, b) => (a.date < b.date ? 1 : -1));

export const fatigueOn = (checkins: DailyCheckin[], date: string) => checkins.find((c) => c.date === date)?.fatigue ?? null;

/** How long the latest run of tired days (5+) is, ending at the last day with a number. */
export function tiredRun(series: FatiguePt[]): number {
  let n = 0, prev: string | null = null;
  for (const p of series) {
    if (p.fatigue < 5) break;
    if (prev && addDays(p.date, 1) !== prev) break; // a gap ends the run
    n++; prev = p.date;
  }
  return n;
}

/** One line for the coach (and recap): the last 14 days of fatigue. Empty when there's none. */
export function fatigueLine(checkins: DailyCheckin[], today: string): string {
  const s = fatigueSeries(checkins).filter((p) => p.date > addDays(today, -14));
  if (!s.length) return "";
  const avg = Math.round((s.reduce((a, p) => a + p.fatigue, 0) / s.length) * 10) / 10;
  const run = tiredRun(s);
  return `Fatigue (0 fresh - 10 wiped), last 14 days newest first: ${s.map((p) => `${p.date.slice(5)}: ${p.fatigue}`).join(", ")}. Average ${avg}.${run >= 3 ? ` ${run} tired days (5+) in a row.` : ""}`;
}

/** A pain area that's really fatigue ("Fatigue", "Tired", "Energy"): offered a move to the fatigue scale. */
export const fatigueArea = (areas: PainArea[]) => areas.find((a) => /fatigue|tired|energy|exhaust/i.test(a.name));
