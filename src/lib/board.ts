// The People page's numbers: who's active, and the leaderboard. Pure functions over sessions, so a leaderboard
// everyone can see later reuses the same rules.
import { addDays } from "./rules";
import { weekStart, type GroupKey, type Sess } from "./stats";

export type Period = "7d" | "4w" | "13w";
export const PERIODS: { key: Period; label: string; days: number }[] = [
  { key: "7d", label: "7 days", days: 7 },
  { key: "4w", label: "4 weeks", days: 28 },
  { key: "13w", label: "Quarter", days: 91 },
];
export type Measure = "days" | "streak" | "variety" | "vert";
/** Active days is the main one: a day counts once however hard it was, so nobody wins by overdoing it. */
export const MEASURES: { key: Measure; label: string; about: string }[] = [
  { key: "days", label: "Active days", about: "Days with at least one session. Two in a day still count once." },
  { key: "streak", label: "Streak", about: "Weeks in a row with at least one session. This week can still be empty." },
  { key: "variety", label: "Variety", about: "Different kinds of activity: gym, tour, resort, bike, run, hike, swim." },
  { key: "vert", label: "Vert", about: "Feet climbed on logged tours." },
];

export type Score = { days: number; sessions: number; variety: number; vert: number };
export type DayMark = "train" | "open" | "";
export type Activity = "active" | "quiet" | "away" | "invited";
export type BoardPerson = {
  id: string; name: string; email: string; role: string; joined: string; intro_done: boolean;
  last_active: string | null; status: Activity;
  last: { what: string; date: string } | null;
  strip: DayMark[]; // the last 14 days, today last
  streak: number;
  scores: Record<Period, Score>;
};

export function scoreFor(sess: Pick<Sess, "date" | "group" | "vert">[], today: string, days: number): Score {
  const from = addDays(today, -(days - 1));
  const mine = sess.filter((s) => s.date >= from && s.date <= today);
  return {
    days: new Set(mine.map((s) => s.date)).size,
    sessions: mine.length,
    variety: new Set(mine.map((s) => s.group).filter((g: GroupKey) => g !== "other")).size,
    vert: mine.reduce((a, s) => a + s.vert, 0),
  };
}
export const scoresFor = (sess: Parameters<typeof scoreFor>[0], today: string) =>
  Object.fromEntries(PERIODS.map((p) => [p.key, scoreFor(sess, today, p.days)])) as Record<Period, Score>;

/** Weeks in a row with a session, ending this week (or last week while this one is still empty). */
export function weekStreak(dates: string[], today: string): number {
  const has = new Set(dates.filter((d) => d <= today).map(weekStart));
  let w = weekStart(today);
  if (!has.has(w)) w = addDays(w, -7);
  let n = 0;
  for (; has.has(w); w = addDays(w, -7)) n++;
  return n;
}

/** The last 14 days: trained, just opened the app, or neither. */
export const dayStrip = (trained: Set<string>, opened: Set<string>, today: string): DayMark[] =>
  Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)).map((d) => (trained.has(d) ? "train" : opened.has(d) ? "open" : ""));

/** Here in the last week = active, the last three = quiet, longer = away. Never signed in = invited. */
export function statusOf(lastActive: string | null, now: number): Activity {
  if (!lastActive) return "invited";
  const d = (now - +new Date(lastActive)) / 86400000;
  return d <= 7 ? "active" : d <= 21 ? "quiet" : "away";
}

export type Ranked = { person: BoardPerson; value: number; rank: number | null };
/** Highest first. Ties share a place; nothing yet = no place. */
export function rank(people: BoardPerson[], measure: Measure, period: Period): Ranked[] {
  const val = (p: BoardPerson) => (measure === "streak" ? p.streak : p.scores[period][measure]);
  const rows = people.map((person) => ({ person, value: val(person) })).sort((a, b) => b.value - a.value || a.person.name.localeCompare(b.person.name));
  return rows.map((r) => ({ ...r, rank: r.value > 0 ? rows.findIndex((x) => x.value === r.value) + 1 : null }));
}
