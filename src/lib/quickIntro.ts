// The quick intro: a few tap-to-answer questions instead of a long chat interview. The answers become the intro
// text the coach reads (profiles.intro), and one message hands them to the coach, which builds a starter week
// right away and lets them tweak it from there. The same form, prefilled, is the "refresh" when plans go stale.
import { INTRO_FIELDS, type AppData, type Intro, type Profile } from "./types";

export type QuickAnswers = {
  goals?: string[];
  days?: number;
  minutes?: number;
  where?: string;
  level?: string;
  enjoy?: string[];
  pain?: "none" | "yes";
  painWhere?: string;
  watch?: "yes" | "no";
  extra?: string;
  /** when the form was last sent (ISO) */
  at?: string;
  /** the text this form wrote into each intro field, so a redo replaces only that part */
  gen?: Partial<Record<(typeof INTRO_FIELDS)[number], string>>;
};

export const GOAL_OPTS = ["Get stronger", "More energy and fitness", "Lose weight", "Train for an event or sport", "Come back from an injury", "Just be consistent"];
export const DAY_OPTS = [2, 3, 4, 5, 6];
export const MINUTE_OPTS = [20, 30, 45, 60];
export const WHERE_OPTS = ["Home - no weights", "Home - some weights", "Gym", "A mix"];
export const LEVEL_OPTS = ["Just starting", "Some", "Pretty fit", "Very fit"];
export const ENJOY_OPTS = ["Strength", "Running", "Cycling", "Hiking", "Skiing", "Yoga and mobility", "HIIT or classes", "Swimming", "Surfing"];

/** The questions, each tied to the intro field (or the goals) it fills. */
export type QuestionKey = "goals" | "week" | "where" | "level" | "enjoy" | "pain" | "watch";
const FIELD_OF: Record<Exclude<QuestionKey, "goals">, (typeof INTRO_FIELDS)[number]> = {
  week: "schedule", where: "equipment", level: "experience", enjoy: "likes", pain: "injuries", watch: "watch",
};
export const QUESTIONS: QuestionKey[] = ["goals", "week", "where", "level", "enjoy", "pain", "watch"];

/** The saved form answers, if any. */
export const savedQuick = (p: Pick<Profile, "intro">): QuickAnswers | undefined => (p.intro as Intro & { quick?: QuickAnswers } | undefined)?.quick;

/**
 * Which questions to ask. Starting (or picking up) the intro skips anything they already told the coach in chat,
 * so someone halfway through only answers the rest. A refresh asks everything, prefilled.
 */
export function questionsToAsk(p: Pick<Profile, "intro" | "goals">, mode: "start" | "refresh"): QuestionKey[] {
  if (mode === "refresh") return QUESTIONS;
  const q = savedQuick(p);
  return QUESTIONS.filter((k) => {
    if (k === "goals") return !p.goals?.trim() || !!q?.goals?.length;
    const said = p.intro?.[FIELD_OF[k]]?.trim();
    // answered by an earlier form = ask again (prefilled); told the coach in chat = skip
    return !said || (q?.gen?.[FIELD_OF[k]] != null && said.startsWith(q.gen[FIELD_OF[k]]!));
  });
}

/** What they already told the coach in chat (labels), for the "kept" line. */
export function alreadyTold(p: Pick<Profile, "intro" | "goals">): (typeof INTRO_FIELDS)[number][] {
  const q = savedQuick(p);
  return INTRO_FIELDS.filter((k) => {
    const said = p.intro?.[k]?.trim();
    return !!said && !(q?.gen?.[k] != null && said.startsWith(q.gen[k]!));
  });
}

/** The intro text each answered question writes. */
export function introText(a: QuickAnswers): Partial<Record<(typeof INTRO_FIELDS)[number], string>> {
  const out: Partial<Record<(typeof INTRO_FIELDS)[number], string>> = {};
  if (a.days || a.minutes) out.schedule = [a.days ? `${a.days} days a week` : "", a.minutes ? `${a.minutes}${a.minutes >= 60 ? "+" : ""} min a session` : ""].filter(Boolean).join(", ");
  if (a.where) out.equipment = a.where;
  if (a.level) out.experience = `Fitness now: ${a.level.toLowerCase()}`;
  if (a.enjoy?.length) out.likes = a.enjoy.join(", ");
  if (a.pain === "none") out.injuries = "Nothing bothering them right now";
  if (a.pain === "yes") out.injuries = a.painWhere?.trim() ? `Bothering them now: ${a.painWhere.trim()}` : "Something is bothering them now (ask where)";
  if (a.watch) out.watch = a.watch === "yes" ? "Garmin - wants workouts on it" : "No Garmin workouts";
  return out;
}

/** Keep what they said in chat: the form's text replaces only what an earlier form wrote. */
export function mergeField(formText: string | undefined, prev: string | undefined, prevGen: string | undefined): string | undefined {
  const p = (prev ?? "").trim();
  if (!formText) return p || undefined;
  const extra = prevGen != null && p.startsWith(prevGen) ? p.slice(prevGen.length).replace(/^\s*-\s*/, "").trim() : p;
  return [formText, extra].filter(Boolean).join(" - ").slice(0, 600);
}

/** The intro to save: the form's answers merged into what's there, with the answers kept for next time. */
export function mergedIntro(prev: Intro & { quick?: QuickAnswers }, a: QuickAnswers, now: string): Intro & { quick: QuickAnswers } {
  const gen = introText(a);
  const out: Intro & { quick: QuickAnswers } = { ...prev, quick: { ...a, at: now, gen } };
  for (const k of INTRO_FIELDS) {
    const v = mergeField(gen[k], prev[k], prev.quick?.gen?.[k]);
    if (v) out[k] = v; else delete out[k];
  }
  return out;
}

export const QUICK_PREFIX = { start: "My quick start:", refresh: "My refresh:" } as const;
export const isQuickMessage = (t: string) => t.startsWith(QUICK_PREFIX.start) || t.startsWith(QUICK_PREFIX.refresh);

/** The one message that hands the answers to the coach. */
export function quickMessage(a: QuickAnswers, mode: "start" | "refresh"): string {
  const lines: string[] = [];
  if (a.goals?.length) lines.push(`Goal: ${a.goals.join(", ")}`);
  const t = introText(a);
  if (t.schedule) lines.push(`Week: ${t.schedule}`);
  if (a.where) lines.push(`Where: ${a.where}`);
  if (a.level) lines.push(`Fitness now: ${a.level}`);
  if (a.enjoy?.length) lines.push(`I enjoy: ${a.enjoy.join(", ")}`);
  if (a.pain) lines.push(`Pain or injury now: ${a.pain === "none" ? "none" : a.painWhere?.trim() || "yes"}`);
  if (a.watch) lines.push(`Garmin workouts: ${a.watch}`);
  if (a.extra?.trim()) lines.push(`Also: ${a.extra.trim()}`);
  const ask = mode === "start" ? "Build me a starter week from this - I'll tweak it from there." : "Refresh my plan to fit this - keep what's working.";
  return `${QUICK_PREFIX[mode]}\n${lines.map((l) => `- ${l}`).join("\n")}\n${ask}`;
}

/** Did they start the intro in chat and leave it? (not done, but some answers saved) */
export const introStarted = (p: Pick<Profile, "intro" | "onboarded_at">) => p.onboarded_at === null && INTRO_FIELDS.some((k) => p.intro?.[k]?.trim());

const DAY = 86_400_000;
/** Weeks without a plan, goals or program change: time to ask "goals or week changed?". Null = not due. */
export const REFRESH_DAYS = 28;
export function refreshDue(data: Pick<AppData, "plans" | "programs" | "profile">, now: Date): number | null {
  if (data.profile.onboarded_at === null) return null; // the intro card asks instead
  if (!data.plans.some((p) => p.items?.length)) return null; // no plan to refresh: Today asks them to build one
  const stamps = [
    ...data.plans.map((p) => p.updated_at),
    ...data.programs.map((p) => (p as { updated_at?: string }).updated_at),
    data.profile.goals_updated_at, data.profile.onboarded_at, savedQuick(data.profile)?.at,
  ].filter((s): s is string => !!s).map((s) => +new Date(s)).filter((n) => !Number.isNaN(n));
  if (!stamps.length) return null;
  const days = Math.floor((+now - Math.max(...stamps)) / DAY);
  return days >= REFRESH_DAYS ? days : null;
}
