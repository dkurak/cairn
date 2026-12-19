// Body page numbers: how you've felt per day, and what goes on around a pain rise (what came before it, how long until it eases).
import type { AppData, DailyCheckin, Feel, LogEntry, PainArea, PainCheck } from "./types";
import { addDays } from "./rules";
import { daysBetween } from "./format";
import { allSessions, groupInfo, type GroupKey, type Sess } from "./stats";

/** One feel per day: the day's check-in, else the latest session's feel that day. */
export function feelByDay(checkins: DailyCheckin[], log: Pick<LogEntry, "date" | "feel" | "created_at">[]): Map<string, Feel> {
  const m = new Map<string, Feel>();
  const latest = [...log].filter((e) => e.feel).sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  for (const e of latest) m.set(e.date, e.feel as Feel);
  for (const c of checkins) if (c.feel) m.set(c.date, c.feel);
  return m;
}

/** A rise: the daily check went up 2+ vs the check before it (within 4 days), or crossed into 4+. */
export const RISE_BY = 2;
const GAP = 4;
export const LEAD_DAYS = 2; // the 2 days before plus the day itself

export type Rise = {
  date: string;        // the day it went up
  from: number;        // the check before
  peak: number;
  peakDate: string;
  down1: number | null; // days from the peak until 1 notch lower (null = not yet)
  down2: number | null; // ... 2 notches lower
  lead: Sess[];         // sessions in the 2 days before and on the day
  fatigue: number | null; // highest fatigue in the lead-up
};

export type RiseSummary = {
  rises: Rise[];
  avgDown1: number | null;
  avgDown2: number | null;
  stillUp: number;      // rises that haven't come down 1 notch yet
  /** activity types that show up before rises more than on ordinary days */
  before: { key: GroupKey; label: string; inRises: number; risePct: number; basePct: number }[];
  fatigueBefore: number | null; // avg highest fatigue in the lead-up to rises
  fatigueBase: number | null;   // avg fatigue overall
  bigTour: number | null;       // biggest tour vert in a lead-up
  checkDays: number;
};

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

export function painRises(area: PainArea, data: Pick<AppData, "checks" | "checkins" | "log" | "workouts" | "activities">, start: string, end: string): RiseSummary {
  const series = data.checks.filter((c: PainCheck) => c.area_id === area.id).sort((a, b) => (a.date < b.date ? -1 : 1));
  const sess = allSessions(data as AppData);
  const fat = new Map(data.checkins.filter((c) => c.fatigue != null).map((c) => [c.date, c.fatigue as number]));
  const leadOf = (d: string) => { const from = addDays(d, -LEAD_DAYS); return sess.filter((s) => s.date >= from && s.date <= d); };
  const fatOf = (d: string) => { const v = Array.from({ length: LEAD_DAYS + 1 }, (_, i) => fat.get(addDays(d, -i))).filter((x): x is number => x != null); return v.length ? Math.max(...v) : null; };

  const rises: Rise[] = [];
  for (let i = 1; i < series.length; i++) {
    const prev = series[i - 1], cur = series[i];
    if (cur.date < start || cur.date > end) continue;
    if (daysBetween(prev.date, cur.date) > GAP) continue;
    const up = cur.pain - prev.pain;
    if (!(up >= RISE_BY || (prev.pain <= 3 && cur.pain >= 4))) continue;
    // ride it up to the peak (a rise that keeps climbing is one rise)
    let j = i;
    while (j + 1 < series.length && series[j + 1].pain >= series[j].pain && daysBetween(series[j].date, series[j + 1].date) <= GAP) j++;
    const peak = series[j];
    const after = series.slice(j + 1);
    const d1 = after.find((c) => c.pain <= peak.pain - 1);
    const d2 = after.find((c) => c.pain <= peak.pain - 2);
    rises.push({
      date: cur.date, from: prev.pain, peak: peak.pain, peakDate: peak.date,
      down1: d1 ? daysBetween(peak.date, d1.date) : null,
      down2: d2 ? daysBetween(peak.date, d2.date) : null,
      lead: leadOf(cur.date), fatigue: fatOf(cur.date),
    });
    i = j; // skip the climb
  }

  // baseline: every checked day in the range, same lead-up window
  const days = series.filter((c) => c.date >= start && c.date <= end).map((c) => c.date);
  const groupsIn = (s: Sess[]) => new Set(s.map((x) => x.group));
  const baseSets = days.map((d) => groupsIn(leadOf(d)));
  const riseSets = rises.map((r) => groupsIn(r.lead));
  const keys = new Set<GroupKey>(riseSets.flatMap((s) => [...s]));
  const before = [...keys].map((key) => {
    const inRises = riseSets.filter((s) => s.has(key)).length;
    const base = baseSets.filter((s) => s.has(key)).length;
    return { key, label: groupInfo(key).label, inRises, risePct: Math.round((inRises / rises.length) * 100), basePct: days.length ? Math.round((base / days.length) * 100) : 0 };
  }).sort((a, b) => b.risePct - b.basePct - (a.risePct - a.basePct));

  const fatBase = [...fat.entries()].filter(([d]) => d >= start && d <= end).map(([, v]) => v);
  const tours = rises.flatMap((r) => r.lead.filter((s) => s.group === "tour").map((s) => s.vert));
  return {
    rises,
    avgDown1: avg(rises.flatMap((r) => (r.down1 == null ? [] : [r.down1]))),
    avgDown2: avg(rises.flatMap((r) => (r.down2 == null ? [] : [r.down2]))),
    stillUp: rises.filter((r) => r.down1 == null).length,
    before,
    fatigueBefore: avg(rises.flatMap((r) => (r.fatigue == null ? [] : [r.fatigue]))),
    fatigueBase: avg(fatBase),
    bigTour: tours.length ? Math.max(...tours) : null,
    checkDays: days.length,
  };
}
