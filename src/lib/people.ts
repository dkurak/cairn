// People progress (admin only): how far each person has got through Cairn - added, signed in, coach, intro, plan,
// first session, logging regularly. Built from dates and counts only, never what anyone wrote to the coach or logged.
import { addDays } from "./rules";

export type PersonFacts = {
  joined: string;              // YYYY-MM-DD
  last_sign_in: string | null; // ISO time
  intro_done: boolean;
  intro_started: boolean;      // the intro saved something, or they wrote to the coach
  coach_msgs: number;          // messages they sent the coach
  last_coach: string | null;   // ISO time of their last coach message
  program: "active" | "saved" | null; // an active program, one saved but not running, or none (titles stay private)
  plan_items: number;          // items in their home plan
  sessions: string[];          // dates of logged sessions (not hip checks or rest days)
  checks: string[];            // dates of hip checks
  seen: string[];              // dates they had the app open (usage_events)
};

export type Step = { key: string; label: string; done: boolean; when?: string | null };

export type Progress = {
  steps: Step[];
  stage: string;          // the first step not done, or "Logging regularly"
  sessions_7: number;
  sessions_30: number;
  sessions_total: number;
  checks_30: number;
  days_open_14: number;
  last_seen: string | null; // YYYY-MM-DD, the latest sign of life
};

const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);
const inLast = (dates: string[], today: string, n: number) => dates.filter((d) => d > addDays(today, -n) && d <= today);
const maxOf = (xs: (string | null | undefined)[]) => xs.filter((x): x is string => !!x).sort().pop() ?? null;

/** Regular = at least 3 sessions in the last 14 days. */
export const REGULAR = { sessions: 3, days: 14 };

export function progressOf(f: PersonFacts, today: string): Progress {
  const sessions = [...f.sessions].sort();
  const recent = inLast(sessions, today, REGULAR.days).length;
  const steps: Step[] = [
    { key: "added", label: "Added", done: true, when: f.joined },
    { key: "signed_in", label: "Signed in", done: !!f.last_sign_in, when: day(f.last_sign_in) },
    { key: "coach", label: "Talked to the coach", done: f.coach_msgs > 0, when: day(f.last_coach) },
    { key: "intro", label: f.intro_done ? "Finished the intro" : f.intro_started ? "Intro started, not finished" : "Intro", done: f.intro_done },
    { key: "plan", label: f.program === "active" ? "Has a program running" : f.program ? "Has a program (not running)" : f.plan_items > 0 ? "Has a home plan" : "Has a plan", done: !!f.program || f.plan_items > 0 },
    { key: "first", label: "Logged a session", done: sessions.length > 0, when: sessions[0] ?? null },
    { key: "regular", label: `Logging regularly (${REGULAR.sessions}+ in ${REGULAR.days} days)`, done: recent >= REGULAR.sessions },
  ];
  const next = steps.find((s) => !s.done);
  const stage = !next ? "Logging regularly"
    : next.key === "signed_in" ? "Hasn't signed in"
    : next.key === "coach" ? "Signed in, hasn't talked to the coach"
    : next.key === "intro" ? (f.intro_started ? "Stopped partway through the intro" : "Hasn't started the intro")
    : next.key === "plan" ? "No plan yet"
    : next.key === "first" ? "Has a plan, nothing logged"
    : "Logged, not regular yet";
  return {
    steps, stage,
    sessions_7: inLast(sessions, today, 7).length,
    sessions_30: inLast(sessions, today, 30).length,
    sessions_total: sessions.length,
    checks_30: inLast(f.checks, today, 30).length,
    days_open_14: new Set(inLast(f.seen, today, 14)).size,
    last_seen: maxOf([day(f.last_sign_in), day(f.last_coach), sessions[sessions.length - 1], maxOf(f.checks), maxOf(f.seen)]),
  };
}
