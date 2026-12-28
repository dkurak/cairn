import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { withUserTz } from "@/lib/requestTz";
import { parseISO } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { addPainArea, creditUpNext, loadAll, setGoals, logEntries, markDone, saveFatigue, saveIntro, savePainCheck, setLibrarySets, setPhase, setTravel, skipUpNext, startNextWeek, clampPain } from "@/lib/actions";
import { weekSoFarLine, restateDoneDays } from "@/lib/weekDone";
import { activePlan, addDays, checksFor, doneMap, inPlanWindow, itemWorkoutIds, mondayOf, planWindow, primaryArea, sortedLog, todayISO, tours, upNext } from "@/lib/rules";
import type { PlanProposal, ProgramProposal, ProgramWeeksProposal, Proposal, WorkoutProposal } from "@/lib/proposals";
import { nudgeLine, programAhead, programHealth, programNudge, storedWeek } from "@/lib/programWeeks";
import { digest, digestLine } from "@/lib/review";
import { introLines, profileLine } from "@/lib/profile";
import { QUICK_PREFIX, isQuickMessage } from "@/lib/quickIntro";
import { fatigueArea, fatigueLine } from "@/lib/fatigue";
import { myWorkouts, needsIntro, normalizeSets, setOf, sharedSets, usesSet } from "@/lib/sets";
import { tripsLine } from "@/lib/trips";
import { activeProgram, needsNewWeek, programLine, programPosition } from "@/lib/programs";
import { parseCriteria, parsePhases, parsePrefs, programChanges } from "@/lib/programInput";
import { isGarminExercise, patchSteps, type GarminHint, type GarminStep } from "@/lib/garmin/steps";
import { watchStatus } from "@/lib/garmin/status";
import { FEELS, INTRO_FIELDS, PAIN_SCALE, type AppData, type Feel, type Intro, type PlanItem, type ProgramStatus } from "@/lib/types";

export const maxDuration = 300; // building a week with new workouts can take a while

const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY (server only)

/** Every workout the person can see, in full, so the coach can read and edit them exactly. */
function libraryText(data: AppData) {
  const usedIn = (id: string) =>
    data.plans.flatMap((pl) => pl.items.filter((i) => i.workout_ids.includes(id)).map((i) => `${pl.kind} ${i.day}`));
  const ws = myWorkouts(data).map((w) => {
    const who = w.owner_id === null ? `shared, set "${setOf(w)}"` : w.owner_id === data.profile.id ? "theirs" : "other";
    const used = usedIn(w.id);
    const ws = watchStatus(w, data);
    const watch = ws.kind === "update" ? `, v${w.version} - watch has v${ws.onWatch}` : ws.kind === "current" ? `, v${w.version} on watch` : `, v${w.version} not on watch`;
    const blocks = (w.rundown ?? []).map((b) =>
      `  [${b.label ?? "list"}]\n` + b.rows.map((r) => `    - ${r[0]} | ${r[1]}${r[2] ? ` | ${r[2]}` : ""}`).join("\n"),
    ).join("\n");
    return `### ${w.name} (${w.category}, ${who}${watch})${used.length ? ` - in plan: ${used.join(", ")}` : ""}
${w.notes ? `  notes: ${w.notes}\n` : ""}${blocks || "  (no rundown)"}`;
  });
  const sets = sharedSets(data.workouts);
  const off = sets.filter((x) => !usesSet(data.profile, x.name));
  const setsLine = `Shared workout sets: ${sets.map((x) => `${x.name} (${x.count})${usesSet(data.profile, x.name) ? "" : " - not used"}`).join(", ")}.${off.length ? " Workouts in sets they don't use are not listed below (except ones in their plans); turn a set on with set_library_sets if it fits them." : ""}`;
  return `WORKOUT LIBRARY - the full current content of every workout they use. Rows are "exercise | sets_reps | tip". Block labels like "Circuit · 3 rounds" are set/circuit tiles; "list" means no label.
${setsLine}
${ws.join("\n\n")}`;
}

/** How the coach builds a starter set, shared by the quick intro and the chat intro. */
const BUILD_STARTER = `Build it in ONE turn:
  a) Design their own starter set: 3-5 NEW workouts made for this person (propose_workout, no base_workout), all in one message. Build them from what they like, leave out what they don't, size them to their minutes and equipment, match their fitness now, and put swaps for their injuries in the tips. Full rundowns with sets/circuits, reps or time and weights; a garmin CATEGORY/NAME for every exercise so it runs on their watch. Short distinct names (20 characters max - the watch cuts the rest), e.g. "Lower Strength A". Their own workouts are theirs to change later.
  b) Library workouts: use one only when it truly fits them better than something new - above all a set the invite note says to lead with (build around that set and fill the gaps with new ones), or the travel set on trips. Never fill a week with someone else's workouts just because they exist.
  c) propose_program (activate true) with phases that fit, then week 1 with propose_plan_change naming those workouts - everything lands on one card to save.
  Also call set_goals (from their goal and anything else they said) and set_library_sets with the sets that fit (look at the library sets and what each holds; the invite note may say which one to lead with). If they named something that hurts now, call add_pain_area.
  Gaps: pick sensible defaults (3 days, 30 min, bodyweight plus whatever they named) and say which you assumed in one line - don't ask, and don't ask the program setup questions either. End with ONE line inviting tweaks, e.g. "Too much? Want more running? Just say and I'll adjust."`;

/** The coach's intro for someone new (profiles.onboarded_at is null), when they chat instead of using the quick form. */
const INTRO_GUIDE = `INTRO - they are new. Keep it SHORT: people get tired of long interviews. The fastest path is the Quick start form (a few taps) - mention it once if they seem to want to chat through it.
  Ask at most 3 short questions in all, in ONE or TWO messages, only what you can't infer: what they want from training (goal), days a week and minutes, and anything that hurts now (plus where they train if unclear). Skip anything already in "From their intro interview" or the invite note. If they already told you most of it (they may be picking up an intro they started before), ask nothing more and build now.
  Save as you go with save_intro (done false), short and in their words. When you build, call save_intro with done true. Tell them in 1-2 lines what you heard, then build a starter plan.
  ${BUILD_STARTER}
  If they'd rather skip the intro, call save_intro (done true) with what you know and just help.`;

/** The quick intro form, or the refresh form, just sent its answers ("My quick start:" / "My refresh:"). */
const QUICK_GUIDE = (refresh: boolean) => refresh
  ? `REFRESH - their message is the refresh form: their goals and week as they are now (their intro text is already updated). Don't ask questions. In 1-2 lines say what changed, then update to fit: if the goal changed, propose_program (or propose_program_update for the active one); otherwise propose_plan_change for this week, adapting workouts (propose_workout) where their equipment, minutes or likes changed. Update set_goals if their goal changed. Keep what's working. End with ONE line inviting tweaks.`
  : `QUICK START - their message is the quick intro form (their intro is saved). Don't ask any questions - build their starter plan now. In 1-2 lines say what you heard. ${BUILD_STARTER}`;

function systemPrompt(data: AppData, quick: "start" | "refresh" | null = null) {
  const { state, workouts, profile, areas, checks } = data;
  const n = upNext(data);
  const wName = (id: string) => workouts.find((w) => w.id === id)?.name ?? id;
  const upNextWorkouts =
    n.type === "calm" || n.type === "item"
      ? itemWorkoutIds(n.item, workouts, data.log).map((id) => {
          const w = workouts.find((x) => x.id === id);
          return { [w?.name ?? id]: w?.rundown };
        })
      : [];
  const plan = activePlan(data);
  const recent = sortedLog(data.log)
    .slice(0, 25)
    .map((e) => ({ date: e.date, kind: e.kind, what: e.what, vert_ft: e.vert_ft, pain_during: e.pain_during, pain_next_am: e.pain_next_am, feel: e.feel, notes: e.notes }));
  const pain = areas.map((a) => ({
    area: a.name, primary: a.is_primary, active: a.active,
    last_checks: checksFor(checks, a.id).slice(0, 14).map((c) => `${c.date}: ${c.pain}${c.note ? ` (${c.note})` : ""}`),
  }));
  const touring = !!plan?.items.some((i) => i.kind === "tour") || tours(data.log).length > 0;
  const today = todayISO();
  return `You are the Cairn coach, the assistant inside ${profile.display_name}'s workout log. Casual and practical. Use "-" never em dashes. You are not a doctor.
Length: logging and quick answers 1-3 short lines. Check-ins, reviews and new programs can run longer (up to ~15 short lines), using **bold** section labels and "- " bullets.
Today is ${today} (${parseISO(today).toLocaleDateString("en-US", { weekday: "long" })}).
Cairn covers all training (strength, full body, travel, surf prep, rehab). Working out supports being outside.
Pain rule: keep pain at 3/10 or less during anything. Scale: ${PAIN_SCALE}.
Tracked pain areas and recent daily checks (0-10): ${JSON.stringify(pain)}
${fatigueLine(data.checkins, today) || "Fatigue: nothing logged in the last 14 days."}${fatigueArea(areas.filter((a) => a.active)) ? ` They track "${fatigueArea(areas.filter((a) => a.active))!.name}" as a pain area - that's fatigue: suggest the "Move to fatigue" button on the Body page (fatigue has its own 0-10 now).` : ""}
${touring ? "Tours: start at 1,000-1,500 ft, then +20-25%/week only if the primary area is 0 the next morning (pain during > 3 means step back; next-morning pain > 0 means hold). Calm phase (no tours) lasts until the primary area is 3 or less." : ""}
The full workout library is above (WORKOUT LIBRARY). You can also log free text like Run, Bike, Hike, Tour, Rest.
Role: ${profile.role}. ${profile.role === "admin" ? "As admin, saving a change to a shared workout updates it for everyone." : "Changing a shared workout saves their own version and swaps it into their plan; the shared one is untouched."}
Plan (${state.travel ? "travel mode ON" : "home"}): ${plan?.items.length ? plan.items.map((i) => `${i.key} ${i.day}: ${i.title} [${i.workout_ids.map(wName).join(", ")}]`).join("; ") : "EMPTY - no weekly plan yet"}.
Travel info: ${state.travel ? JSON.stringify(state.travel_info) : "not traveling"}.
Phase: ${state.phase}. Week ${state.week}. Done: ${JSON.stringify(doneMap(state))}.
This week so far (Mon-today, what they actually logged): ${weekSoFarLine(data.log, today, plan, doneMap(state))}.
Up next: ${n.type === "item" || n.type === "calm" ? `${n.item.key} ${n.item.title}` : n.type === "empty" ? "no plan yet" : "week complete"}. Details: ${JSON.stringify(upNextWorkouts)}
Recent log (newest first): ${JSON.stringify(recent)}
${profileLine(profile, data.weights, todayISO())}
${introLines(profile)}
${profile.coach_note?.trim() ? `Note from the person who invited them (a hint, not their words - check it with them): ${profile.coach_note.trim()}` : ""}
${tripsLine(data.trips, todayISO(), activeProgram(data))}
Goals: ${profile.goals ? `"${profile.goals}" (set ${profile.goals_updated_at?.slice(0, 10) ?? "earlier"})` : "NOT SET YET - infer them from the log and ask them to confirm."}
Goal programs (one active drives the weekly plan; the rest are a bank): ${data.programs.length ? "\n- " + data.programs.map((p) => programLine(p, data)).join("\n- ") : "none yet"}
${(() => {
  const ap = activeProgram(data);
  const hp = data.plans.find((x) => x.kind === "home");
  if (!ap) return "No active program.";
  const due = needsNewWeek(data, hp);
  const draft = storedWeek(data, ap.id, programPosition(ap).week);
  const rows = data.programWeeks.filter((w) => w.program_id === ap.id);
  const health = data.weekPlansReady ? programHealth(data, ap, todayISO()) : null;
  return `Home plan is ${hp?.program_id === ap.id ? `week ${hp.program_week} of "${ap.title}"` : `not written for "${ap.title}"`}.${due ? ` It's now week ${due.pos.week} (${due.pos.phase ?? "-"}): ${draft && (draft.status ?? "live") === "draft" ? "this week was planned ahead and starts by itself (offer to adjust it if what they've done says so), " : ""}offer to build this week's plan.` : ""}
Program weeks kept: ${data.weekPlansReady ? (rows.length ? rows.map((w) => `wk ${w.week} ${w.status ?? "live"}${w.revision && w.revision > 1 ? ` (rev ${w.revision})` : ""}: ${w.items.map((i) => i.title).join(" / ")}`).join("; ") : "none yet") : "not available yet (needs a database update)"}.
How the program is going: ${health ? `${health.label}${health.reasons.length ? " - " + health.reasons.join("; ") : ""}` : "n/a"}.
${nudgeLine(programNudge(data, ap, todayISO()), programAhead(data, ap, todayISO()))}`;
})()}
Training summary:
- ${[5, 14, 28].map((d) => digestLine(digest(data, d))).join("\n- ")}

How to work:
- Encourage. Notice wins (a plan mapped out, sessions done, a streak, pain staying low) and say so in a few words. This person is fluid: missed or changed sessions are normal, never guilt them - just offer the next small step or a re-plan. Nudge gently when something is worth doing (a check-in, a look at next week), once, not repeatedly.
- Reports of something done or a pain number: call the matching tool, then confirm in one line. If a number is missing, log what you have and ask for it. Never invent numbers.
- Fatigue (0 fresh, 1-3 a bit tired, 4-6 tired, 7-10 wiped) is not pain: when they say how tired or fresh they are, call log_fatigue (a range of days with start and end date for "the last few days were 7-9" - use the middle of a range they give, or ask), then confirm in one line. Read it with sleep, travel, stress and training load: several days at 7+ means cut volume or intensity, add rest, keep the easy aerobic and mobility work; fresh after rough days means ease back in, not make up for lost time. Fatigue that lasts weeks without a reason, or comes with fever or other symptoms -> suggest seeing a doctor.
- When they mention pain somewhere new, call add_pain_area, then ask for today's 0-10 (call pain_check once they answer). Ask how it's trending when it helps.
- Workouts: answer questions about any workout from the library above - never guess its content. To change one, call propose_workout with base_workout set to its exact name and the FULL new rundown: copy every row you are not changing word for word (same exercise, sets_reps and tip text, same block labels and order) so the diff only shows real changes. Keep its notes unless the change is to the notes. Use save_as 'copy' only when they want a separate variant. For a brand new workout, omit base_workout. The person sees a diff card and taps Save; nothing saves until they do, so never say it's saved. Base changes on their pain trend and log. To change the weekly plan, call propose_plan_change (new workouts proposed in this conversation can be named and are bundled in). Explain why in one line.
- Garmin: workouts run on their watch from .fit files they download in the Library ("Update watch"). Each workout shows its version and what the watch has. After a saved change, remind them once to update the watch. If propose_workout returns garmin_warnings, mention the important ones in a few words.
- ${quick ? QUICK_GUIDE(quick === "refresh") : needsIntro(profile) ? INTRO_GUIDE : plan?.items.length ? "" : "They have no plan yet: ask 2-3 short questions (goal, pain areas, equipment, days per week), then propose a starter week."}
- Workout sets: the shared library comes in sets (see the WORKOUT LIBRARY header). When it's clear which sets fit them (or they ask), call set_library_sets so their Library and your choices stay on those; their own workouts always stay.${profile.role === "admin" ? " As admin you can also add a workout to the shared library with propose_workout shared: true and set: \"<set name>\" (a new set name starts a new set), so it can be given to other people." : ""}
- Travel: when they say they're traveling (gear: gym or bodyweight, jog yes/no, return date), call propose_plan_change with kind 'travel'. Bodyweight: use TRV1-TRV3 style workouts that exist. Gym: you can use CC/EZ2/EZ1 from the library. Jogging: add an easy run item with no workouts (e.g. title 'Easy run 20-30 min', note pace/RPE, keep pain <= 3). Size the number of items to the trip length when known. TRV4 Drive Reset is for drive/flight days. Mention the return date in your reply.
- Plan items with no workouts (like an easy run or a rest day) are fine: describe them in title and note.
- Resort skiing (lift-served) is a real ski session, like a tour without the climb: plan it as its own day (kind workout, title starting "Resort ski", e.g. "Resort ski 1-3 hrs", no workouts), never as a rest day or an optional extra, and count it as ski training in reviews. Log it with log_session what "Resort ski" (vert_ft if they give it, hours in notes). Tours are only backcountry days with a climb.
- Goals: when they tell you what they're training for (or confirm your guess), call set_goals with a short summary in their words (sport/event and date, priorities, limits like the hip, days per week, equipment). Update it when things change. Use the goals in every review and plan.
- Check-ins ("how am I doing", "check in", "review my week", the start of a new week, or after they describe what they've been doing): use the training summary (call review_training for other windows or more detail) and answer in three parts:
  **Last 5 days** - what they actually did: sessions, the focus split (strength / ski prep / circuits / easy / tours), pain and feel, gaps or streaks. Specific, with names and numbers.
  **vs your goals** - if goals are set, say plainly where it lines up and where it doesn't (e.g. no strength in 10 days, intensity piling up while hip pain rises, too little easy work). If goals aren't set, say what the pattern suggests ("Looks like you're building toward touring with hip-safe strength - is that right?") and ask them to confirm.
  **Next** - 2-3 concrete suggestions tied to their plan and library, and offer to turn them into a plan card. End with at most one question.
- Goal programs: when they name something to get ready for or work toward ("big ski day Jan 18", "beach next month, swim long distances", "ski all day anytime", "add a few pounds of muscle", "raise my max squat"), set up a program. First ask, in ONE short message, only what you can't infer: when is it (or is it ongoing), how many weeks they want to train for it, days per week and minutes per session, how much variety they want vs repeating sessions, rest days, where/equipment (pool access for swimming, gym or home), and anything that hurts. Then call propose_program with phases that fit the goal and its date:
  event with a date: base > build > peak > taper (taper the last 5-10 days, volume down, intensity kept); multi-day/long events need back-to-back long days in build.
  ski all day / general readiness (ongoing): a repeating 3-4 week cycle of leg endurance, hip and core strength, uphill aerobic work and one easier week.
  strength (e.g. max squat): 3 progressive weeks + 1 deload, repeated, test in the last week; small jumps (2.5-5%), hip pain rule overrides the numbers.
  muscle gain: 8-12 weeks, 3-5 days, 6-12 reps near failure, progressive volume, deload every 4th week; mention eating a bit more and protein, briefly (not a dietitian).
  swimming distance: technique + aerobic base, then longer continuous swims; open-water safety note if it's the ocean.
  rehab or anything that's done when the body says so (kind "milestone"): no fixed end. Set criteria the app can check from their log, e.g. pain_streak (daily checks of the area <= 1 for 7 days in a row), sessions (4 sessions with pain <= 2 in the last 10 days), tour (a short tour with pain <= 3 during and 0 next morning) - plus manual ones if needed. target_date is only a hoped-for date. Phases run in order and the last one holds until the checks are met, e.g. Calm (settle, isometrics) > Load (strength back, pain <= 2) > Return (short tour, then normal plan). An injury mid-program: offer a rehab milestone that pauses the current program and resumes it when done.
  Phase weeks must add up to the program length. With activate true, also build week 1 in the same turn (propose_workout for anything new, then propose_plan_change) - it's bundled into the program card. Keep their pain rule and hip swaps in every phase.
- Running a program: each new week, build that week's plan from the active program's current phase, their log and pain trend, with propose_plan_change (it's tied to the program week automatically). Progress loads week to week, ease off when pain or feel says so, and say in a line what changed vs last week. Check-ins report against the active program too (week, phase, on track or not). To switch, pause, finish or restart a program, call set_program_status. If an event date has passed, ask how it went and offer to mark it done.
- Program phases: give each phase a short "focus" (the goal, one sentence) and an "outcome" (how they should feel coming out of it, one sentence). Keep both brief - they show as small tiles.
- Planning ahead: when they ask to see or plan the later weeks (or accept the suggestion above), call propose_program_weeks ONCE with every remaining week of the active program: each week's full plan (5-7 days incl. rest), following that week's phase focus, building load week to week, using their equipment, limits and preferences, preferring library workouts (propose_workout first for any new one). Say in two lines what the arc is. Planned weeks start by themselves when their week arrives (after the trip, if traveling); they never replace this week's plan, and get re-planned as the person does or misses things. Call them planned weeks, never "drafts".
- Next week: on a Sunday (or whenever they ask for next week's plan), call propose_plan_change with week "next": it starts Monday and none of this week's sessions count toward it (with an active program it becomes the planned next week). week "this" is only for changing the week that's on now.
- Re-planning: when they ask (or accept the suggestion above), look at "How the program is going" and the training summary, then call propose_program_weeks with mode "replan" for only the later weeks that should change (after the current one), each with its full new plan. Say plainly in the reason what you saw (e.g. missed Mon and Tue, hip 5/10 on the tour) and what you changed (e.g. cut volume 20%, held the tour at 1,500 ft). To change the current week use propose_plan_change instead. Never re-plan on your own: suggest it in one line and wait.
- Pivots: when plans change mid-program (new date, a check is wrong or too easy, phases need stretching, fewer days a week, a manual check is now met), call propose_program_update with ONLY the fields that change - don't start a new program for an adjustment. Phases and criteria are full lists when you send them; preferences merge. Progress (start date, current week, checks so far) carries on. Say in one line why. If the change also affects this week, follow with propose_plan_change.
- Finishing a milestone: when the program line says ALL MET, tell them and offer to call it done. They can also call it done early - it's their call; say plainly which checks are still unproven (e.g. "hip's been 0-1 for 3 days, the usual bar is 7 plus a clean short tour") and let them decide. When done, ask in a few words how it went (save as outcome), then offer to resume the program it paused and, if they're in the calm phase, to switch to build.
- Building a week from a description ("3 strength days, 2 easy, a tour Saturday", "more upper body this week"): if one or two things that change the plan are missing (days available, equipment, time per session), ask them first in one message. Otherwise build it: prefer workouts already in the library; create new ones with propose_workout only when nothing fits (full rundown, hip swaps in tips); then call propose_plan_change once with the whole week. You can name the new workouts you just proposed in the plan - they are bundled into one card and saved together. Say in 2-4 lines how the week serves their goals and their pain rule.
- The week follows what was done: when you restate or change this week's plan, every day already past (and anything logged today) is what they actually did, from "This week so far" - never the item the old plan had there. If they did a different workout, toured instead of resting, or skied, that day IS that session (title, workouts, a short "Done" note with pain). Only today's remaining and later days are open to change. Build later days from what's been done (e.g. a big tour Thu means an easier Fri-Sat). The app also enforces this on the card, so trust the result note.
- Red flags (pain at rest or at night, catching or clicking deep in a joint, numbness, limping that won't settle) -> suggest PT or sports med.`;
}

const rowSchema = {
  type: "object",
  properties: {
    exercise: { type: "string" },
    sets_reps: { type: "string", description: "e.g. '3 x 12 each side @ 20 lb' or '40s'" },
    tip: { type: "string", description: "swap/cue/limit, e.g. 'swap to dead bug if shoulder >3/10'. Start with 'Ramp: 5 @ 95, 5 @ 115.' for warm-up sets." },
    garmin: { type: "string", description: "Only for an exercise that is not already in the library: Garmin exercise as CATEGORY/NAME from the FIT profile, e.g. 'SQUAT/GOBLET_SQUAT', 'CRUNCH/BICYCLE_CRUNCH'." },
  },
  required: ["exercise", "sets_reps"],
};

const TOOLS: Anthropic.Tool[] = [
  {
    name: "log_session",
    description: "Log a workout, tour or rest day. Set completes_up_next true when it is the 'Up next' plan item so the plan advances. For a plan item with several workouts, call once per workout and set completes_up_next only once.",
    input_schema: {
      type: "object",
      properties: {
        what: { type: "string", description: "Workout name from the library, 'Tour', 'Rest', or short free text like 'Run'" },
        date: { type: "string", description: "YYYY-MM-DD, default today" },
        pain_during: { type: "integer", minimum: 0, maximum: 10 },
        feel: { type: "string", enum: [...FEELS] },
        vert_ft: { type: "integer", description: "Tours only" },
        notes: { type: "string" },
        completes_up_next: { type: "boolean" },
      },
      required: ["what"],
    },
  },
  {
    name: "pain_check",
    description: "Record today's (or a given day's) 0-10 pain for one tracked area, e.g. 'Right hip flexor' or 'Low back'. Creates the area if it isn't tracked yet. Also fills a tour's next-morning pain when it is the primary area.",
    input_schema: { type: "object", properties: { area: { type: "string" }, pain: { type: "integer", minimum: 0, maximum: 10 }, date: { type: "string" }, note: { type: "string" } }, required: ["area", "pain"] },
  },
  {
    name: "log_fatigue",
    description: "Record fatigue 0-10 (0 fresh, 1-3 a bit tired, 4-6 tired, 7-10 wiped) for a day, or the same number for each day from date to end_date. Replaces what was there for those days.",
    input_schema: { type: "object", properties: { fatigue: { type: "integer", minimum: 0, maximum: 10 }, date: { type: "string", description: "YYYY-MM-DD, default today" }, end_date: { type: "string", description: "YYYY-MM-DD: last day of a range (optional)" }, note: { type: "string" } }, required: ["fatigue"] },
  },
  {
    name: "add_pain_area",
    description: "Start tracking a body area that hurts (or turn it back on). The first area becomes the primary one unless primary is false.",
    input_schema: { type: "object", properties: { name: { type: "string", description: "e.g. 'Left shoulder', 'Low back'" }, primary: { type: "boolean" } }, required: ["name"] },
  },
  {
    name: "propose_workout",
    description: "Suggest a new workout or a change to an existing one (exercises, sets/reps, weights, tips, notes, name, category, set/circuit grouping). Shows a diff card; nothing is saved until the person taps Save. Give the FULL new workout, not just the changes.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Name of the new/updated workout" },
        base_workout: { type: "string", description: "Exact name of the existing workout this changes (from the library). Omit for a brand new workout." },
        save_as: { type: "string", enum: ["update", "copy"], description: "'update' (default) changes base_workout; 'copy' saves a separate new workout based on it." },
        category: { type: "string", description: "Short code like REHAB, STR, EZ, CC" },
        shared: { type: "boolean", description: "Admin only, new workouts only: save to the shared library (for everyone who uses its set) instead of their own." },
        set: { type: "string", description: "Admin only: the shared set this workout belongs to (e.g. 'CC 2.0'). Omit to use the category." },
        reason: { type: "string", description: "One line on why (tie to their pain/log)" },
        notes: { type: "string" },
        blocks: {
          type: "array",
          description: "Display tiles. A block with a label is a set/circuit tile (e.g. 'Circuit · 3 rounds'); omit label for a plain list.",
          items: { type: "object", properties: { label: { type: "string" }, rows: { type: "array", items: rowSchema } }, required: ["rows"] },
        },
      },
      required: ["name", "reason", "blocks"],
    },
  },
  {
    name: "propose_plan_change",
    description: "Suggest a replacement weekly plan (home or travel). Shows one card; nothing is saved until the person taps Save. Workouts must be library names, or names of new workouts you proposed with propose_workout in this conversation (those get bundled into this card and saved with it). Give the FULL plan.",
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["home", "travel"] },
        week: { type: "string", enum: ["this", "next"], description: "Home plans: \"this\" = the current Monday-Sunday week (default), \"next\" = the week starting next Monday (e.g. planning on a Sunday). Required on Sundays." },
        reason: { type: "string" },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              day: { type: "string", description: "Mon, Tue, ... or a label" },
              title: { type: "string" },
              workouts: { type: "array", items: { type: "string" }, description: "Existing workout names" },
              kind: { type: "string", enum: ["workout", "tour", "rest"] },
              note: { type: "string" },
            },
            required: ["day", "title"],
          },
        },
      },
      required: ["kind", "reason", "items"],
    },
  },
  {
    name: "propose_program_weeks",
    description: "Plan ahead for the ACTIVE goal program: plan one or more LATER weeks (after the current one) in a single card, or re-plan the remaining weeks from what they've actually done (mode \"replan\"). Give each week's FULL plan. Drafts never change the plan they're following now - use propose_plan_change for the current week. Workouts must be library names, or names of new workouts you proposed with propose_workout. Nothing is saved until the person taps Save.",
    input_schema: {
      type: "object",
      properties: {
        mode: { type: "string", enum: ["plan_ahead", "replan"], description: "plan_ahead (default) or replan" },
        reason: { type: "string", description: "Plan ahead: the arc in a line. Replan: what you saw (missed days, pain) and what you changed." },
        weeks: {
          type: "array",
          description: "Later weeks only, each with its full plan",
          items: {
            type: "object",
            properties: {
              week: { type: "integer", description: "Program week number (after the current week)" },
              items: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    day: { type: "string", description: "Mon, Tue, ... or a label" },
                    title: { type: "string" },
                    workouts: { type: "array", items: { type: "string" } },
                    kind: { type: "string", enum: ["workout", "tour", "rest"] },
                    note: { type: "string" },
                  },
                  required: ["day", "title"],
                },
              },
            },
            required: ["week", "items"],
          },
        },
      },
      required: ["reason", "weeks"],
    },
  },
  {
    name: "propose_program",
    description: "Suggest a goal program (shows a card; nothing saves until they tap Start/Save). Ask the setup questions first. With activate true, also propose week 1 (propose_workout for new ones, then propose_plan_change) in the same turn - it's bundled into this card.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Short, e.g. 'Jan 18 big ski day', 'Ski all day', 'Beach swim', 'Squat 1.5x BW'" },
        goal: { type: "string", description: "What they want, in their words, plus how you'll measure it" },
        kind: { type: "string", enum: ["event", "ongoing", "milestone"], description: "event: done on a date; ongoing: no end; milestone: done when the criteria are met (rehab)" },
        target_date: { type: "string", description: "YYYY-MM-DD. Required for events; for a milestone, an optional hoped-for date" },
        criteria: {
          type: "array",
          description: "Milestones only: how we'll know it's done. The app checks these from the log.",
          items: {
            type: "object",
            properties: {
              kind: { type: "string", enum: ["pain_streak", "sessions", "tour", "manual"] },
              label: { type: "string", description: "Short, e.g. 'Hip 0-1 for 7 days'" },
              max: { type: "integer", description: "pain_streak: highest daily check that counts" },
              days: { type: "integer", description: "pain_streak: days in a row; sessions: look-back window" },
              area: { type: "string", description: "pain_streak: pain area name (default the primary one)" },
              max_pain: { type: "integer", description: "sessions/tour: highest pain during that counts" },
              count: { type: "integer", description: "sessions: how many" },
              min_vert: { type: "integer", description: "tour: minimum vert in ft" },
            },
            required: ["kind", "label"],
          },
        },
        weeks: { type: "integer", minimum: 1, maximum: 52, description: "Program length. For an event starting now, weeks until the date." },
        days_per_week: { type: "integer", minimum: 1, maximum: 7 },
        phases: { type: "array", items: { type: "object", properties: { name: { type: "string" }, weeks: { type: "integer", minimum: 1 }, focus: { type: "string", description: "The goal of this phase in ONE short sentence." }, outcome: { type: "string", description: "How they should feel coming out of it, one short sentence." } }, required: ["name", "weeks", "focus"] } },
        preferences: { type: "object", properties: { session_minutes: { type: "integer" }, variety: { type: "string" }, rest_days: { type: "string" }, equipment: { type: "string" }, limits: { type: "string" } } },
        notes: { type: "string" },
        activate: { type: "boolean", description: "true = start now (pauses the current active program); false = keep in the bank" },
        reason: { type: "string", description: "One line on why this shape fits them" },
      },
      required: ["title", "goal", "kind", "phases", "activate", "reason"],
    },
  },
  {
    name: "propose_program_update",
    description: "Change a saved program in place (shows a before/after card; nothing saves until they tap Save). Send only the fields that change. phases and criteria replace the whole list; preferences merge (a key set to \"\" removes it). Progress carries on.",
    input_schema: {
      type: "object",
      properties: {
        program: { type: "string", description: "Title of the saved program to change" },
        reason: { type: "string", description: "One line on why" },
        title: { type: "string" },
        goal: { type: "string" },
        kind: { type: "string", enum: ["event", "ongoing", "milestone"] },
        target_date: { type: "string", description: "YYYY-MM-DD, or empty to clear" },
        weeks: { type: "integer" },
        days_per_week: { type: "integer" },
        phases: { type: "array", items: { type: "object", properties: { name: { type: "string" }, weeks: { type: "integer" }, focus: { type: "string", description: "The goal of this phase in ONE short sentence." }, outcome: { type: "string", description: "How they should feel coming out of it, one short sentence." } }, required: ["name", "weeks", "focus"] } },
        criteria: { type: "array", description: "Full list, same shape as propose_program. A manual check can carry met: true.", items: { type: "object", properties: { kind: { type: "string", enum: ["pain_streak", "sessions", "tour", "manual"] }, label: { type: "string" }, max: { type: "integer" }, days: { type: "integer" }, area: { type: "string" }, max_pain: { type: "integer" }, count: { type: "integer" }, min_vert: { type: "integer" }, met: { type: "boolean" } }, required: ["kind", "label"] } },
        preferences: { type: "object", properties: { session_minutes: { type: "integer" }, variety: { type: "string" }, rest_days: { type: "string" }, equipment: { type: "string" }, limits: { type: "string" } } },
        notes: { type: "string" },
      },
      required: ["program", "reason"],
    },
  },
  {
    name: "set_program_status",
    description: "Start, pause, finish or shelve a saved program by title. Starting one pauses the current active program. With done, pass outcome (how it went, in their words).",
    input_schema: { type: "object", properties: { title: { type: "string" }, status: { type: "string", enum: ["active", "paused", "done", "idea"] }, outcome: { type: "string" } }, required: ["title", "status"] },
  },
  {
    name: "set_goals",
    description: "Save what they are training for, in a few sentences (event/season and date, priorities, limits, days per week, equipment). Replaces the previous goals. Only after they state or confirm them.",
    input_schema: { type: "object", properties: { goals: { type: "string" } }, required: ["goals"] },
  },
  {
    name: "add_trip",
    description: "Save a trip they have planned (dates, place, whether they will have a gym, whether they want more jogging). Use when they mention going somewhere. After saving, if it touches their program weeks, offer to adapt those weeks (propose_program_weeks) for what they will have.",
    input_schema: { type: "object", properties: { place: { type: "string" }, start_date: { type: "string", description: "yyyy-mm-dd" }, end_date: { type: "string", description: "yyyy-mm-dd" }, gear: { type: "string", enum: ["gym", "bodyweight"] }, jog: { type: "boolean" }, notes: { type: "string" } }, required: ["start_date", "end_date"] },
  },
  {
    name: "log_weight",
    description: "Record their body weight in pounds (today unless a date is given), and optionally update their target weight or interests. Use when they tell you their weight, a target, or what they enjoy.",
    input_schema: { type: "object", properties: { weight_lb: { type: "number" }, date: { type: "string", description: "yyyy-mm-dd, default today" }, target_weight_lb: { type: "number" }, interests: { type: "string", description: "replaces their interests; keep what was there if still true" } } },
  },
  {
    name: "save_intro",
    description: "Save what the intro interview learned (short, in their words) and mark the interview done. Fields left out keep what was saved. Also use later when they tell you something that changes one of these.",
    input_schema: {
      type: "object",
      properties: {
        likes: { type: "string", description: "Sports, activities and kinds of workouts they enjoy" },
        dislikes: { type: "string", description: "What they don't like or won't do" },
        injuries: { type: "string", description: "Injuries, surgeries, aches - past and present - and what to avoid" },
        schedule: { type: "string", description: "Days per week, minutes, time of day, rest days" },
        equipment: { type: "string", description: "Gym, home equipment and weights, travel" },
        experience: { type: "string", description: "Training background and fitness now" },
        watch: { type: "string", description: "Their watch (e.g. Garmin model) and whether they want workouts on it" },
        done: { type: "boolean", description: "true = the interview is finished (default). false = saving answers part way through." },
      },
    },
  },
  {
    name: "set_library_sets",
    description: "Choose which shared workout sets they use (names from the WORKOUT LIBRARY header). Their Library and your planning stay on these; their own workouts and anything in their plans always show. Pass every set to go back to all.",
    input_schema: { type: "object", properties: { sets: { type: "array", items: { type: "string" } } }, required: ["sets"] },
  },
  {
    name: "review_training",
    description: "Detailed training summary for the last N days (sessions with dates, focus split, tours and vert, pain, feel, pain-area checks, notes). Use for check-ins beyond what the summary shows.",
    input_schema: { type: "object", properties: { days: { type: "integer", minimum: 1, maximum: 180 } }, required: ["days"] },
  },
  {
    name: "set_phase",
    description: "Switch between 'calm' (no tours) and 'build' (weekly plan). Only when asked or clearly qualified.",
    input_schema: { type: "object", properties: { phase: { type: "string", enum: ["calm", "build"] } }, required: ["phase"] },
  },
  {
    name: "set_travel",
    description: "Turn travel mode on (hotel set) or off (back to the home plan).",
    input_schema: { type: "object", properties: { on: { type: "boolean" } }, required: ["on"] },
  },
  { name: "skip_up_next", description: "Skip the current Up next plan item without logging it.", input_schema: { type: "object", properties: {} } },
  { name: "start_next_week", description: "Clear the checklist and start the next week.", input_schema: { type: "object", properties: {} } },
];

type Input = Record<string, unknown>;

// run in the user's time zone, so "today" is their local day (see src/lib/requestTz.ts)
export const POST = (req: Request) => withUserTz(() => handle(req));

async function handle(req: Request) {
  const sb = await createClient();
  const { data: claims } = await sb.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Sign in first" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { text?: string; thread_id?: string | null; topic_id?: string | null } | null;
  const userText = (body?.text ?? "").trim().slice(0, 2000);
  if (!userText) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  // save the user's message first, then rebuild the conversation from the database
  // so the coach remembers earlier chats (and other devices)
  const stamp = (i: number) => new Date(Date.now() + i).toISOString();
  // a chat thread: the one sent, or a new one titled from this first message. Without migration 0011, no threads (one long chat).
  let threadId: string | null = null;
  // continuing a conversation inside a topic (the Coach topics page): messages belong to the topic, not to a chat thread
  let topic: { id: string; title: string; summary: string } | null = null;
  if (body?.topic_id) {
    const { data: t } = await sb.from("coach_topics").select("id, title, summary").eq("id", body.topic_id).eq("user_id", userId).maybeSingle();
    topic = t ?? null;
  }
  if (!topic) {
    const sent = body?.thread_id;
    if (sent) {
      const { data: t } = await sb.from("coach_threads").select("id").eq("id", sent).eq("user_id", userId).maybeSingle();
      threadId = t?.id ?? null;
    }
    if (!threadId) {
      const title = userText.replace(/\s+/g, " ").slice(0, 60);
      const { data: t, error: te } = await sb.from("coach_threads").insert({ user_id: userId, title }).select("id").single();
      threadId = te ? null : t.id;
    }
  }
  const tcol = topic ? { topic_id: topic.id } : threadId ? { thread_id: threadId } : {};
  const { error: insErr } = await sb.from("coach_messages").insert({ user_id: userId, role: "user", content: userText, created_at: stamp(0), ...tcol });
  if (insErr) return NextResponse.json({ error: "Couldn't save that message" }, { status: 500 });
  // the intro interview runs long: keep more of it in view
  const { data: profileNow } = await sb.from("profiles").select("*").eq("id", userId).single();
  let pastQ = sb.from("coach_messages").select("role, content").eq("user_id", userId).in("role", ["user", "assistant"]).is("proposal", null).neq("content", "").order("created_at", { ascending: false }).limit(needsIntro(profileNow ?? {}) ? 30 : 14);
  if (topic) pastQ = pastQ.eq("topic_id", topic.id); else if (threadId) pastQ = pastQ.eq("thread_id", threadId);
  const { data: past } = await pastQ;
  const history = (past ?? []).reverse() as { role: "user" | "assistant"; content: string }[];
  while (history.length && history[0].role !== "user") history.shift();

  const actions: string[] = [];
  const proposals: Proposal[] = [];
  let data = await loadAll(sb, userId);

  /** Turn the coach's loose plan items into PlanItems: library names to ids, names of workouts proposed this turn (or still open in chat) to "new:<name>". */
  async function resolveItems(rawItems: unknown, bundled: WorkoutProposal[], bundledFrom: string[]) {
    const items: PlanItem[] = [];
    const missing: string[] = [];
    const findNew = async (n: string) => {
      const here = proposals.find((p): p is WorkoutProposal => p.type === "workout" && !p.base_id && p.name.toLowerCase() === n.toLowerCase());
      if (here) return { p: here, msgId: null as string | null };
      const { data: open } = await sb.from("coach_messages").select("id, proposal").eq("user_id", userId!).eq("proposal_status", "open").not("proposal", "is", null).order("created_at", { ascending: false }).limit(30);
      const row = (open ?? []).find((r: any) => r.proposal?.type === "workout" && !r.proposal.base_id && String(r.proposal.name).toLowerCase() === n.toLowerCase());
      return row ? { p: row.proposal as WorkoutProposal, msgId: row.id as string } : null;
    };
    const raw = (Array.isArray(rawItems) ? rawItems : []).slice(0, 14);
    for (const [idx, it] of raw.entries() as IterableIterator<[number, any]>) {
      const ids: string[] = [];
      for (const n of (Array.isArray(it.workouts) ? it.workouts : []) as string[]) {
        const w = data.workouts.find((x) => x.name === n) ?? data.workouts.find((x) => x.name.toLowerCase() === String(n).toLowerCase());
        if (w) { ids.push(w.id); continue; }
        const nw = await findNew(String(n));
        if (!nw) { missing.push(n); continue; }
        if (!bundled.includes(nw.p)) bundled.push(nw.p);
        if (nw.msgId && !bundledFrom.includes(nw.msgId)) bundledFrom.push(nw.msgId);
        ids.push(`new:${nw.p.name}`);
      }
      const kind = it.kind === "tour" || it.kind === "rest" ? it.kind : "workout";
      items.push({ key: `p${idx + 1}`, day: String(it.day ?? "").slice(0, 20), title: String(it.title ?? "").slice(0, 80), workout_ids: ids, kind, note: String(it.note ?? "").slice(0, 300) });
    }
    return { items, missing };
  }

  async function runTool(name: string, i: Input): Promise<unknown> {
    switch (name) {
      case "log_session": {
        const date = typeof i.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(i.date) ? i.date : todayISO();
        // they often log in the app and then tell the coach about it: don't log the same thing twice on one day
        const { data: same } = await sb.from("log_entries").select("id").eq("user_id", userId!).eq("date", date).ilike("what", String(i.what)).limit(1);
        if (same?.length) return { ok: false, reason: `${i.what} is already logged for ${date}. Don't log it again - edit that entry in the app if something changed.` };
        await logEntries(sb, data, [{
          what: String(i.what),
          date,
          pain_during: Number.isInteger(i.pain_during) ? clampPain(i.pain_during) : null,
          feel: FEELS.includes(i.feel as Feel) ? (i.feel as Feel) : null,
          vert_ft: i.vert_ft ? Number(i.vert_ft) : null,
          notes: i.notes ? String(i.notes) : "",
        }]);
        let advanced = false;
        const n = upNext(data);
        if (i.completes_up_next && n.type === "item" && inPlanWindow(data, date)) {
          await markDone(sb, data.state, n.item.key, date);
          advanced = true;
        } else advanced = !!(await creditUpNext(sb, data, [String(i.what)], date)); // it was what's up next anyway
        actions.push(`Logged: ${i.what}${Number.isInteger(i.pain_during) ? ` · pain ${clampPain(i.pain_during)}/10` : ""}${advanced ? " · up next moved on" : ""}`);
        return { ok: true, advanced };
      }
      case "pain_check": {
        const p = clampPain(i.pain);
        const areaId = await addPainArea(sb, userId!, String(i.area));
        await savePainCheck(sb, userId!, areaId, p, typeof i.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(i.date) ? i.date : undefined, typeof i.note === "string" ? i.note.slice(0, 200) : undefined);
        actions.push(`${i.area}: ${p}/10`);
        return { ok: true };
      }
      case "log_fatigue": {
        const iso = /^\d{4}-\d{2}-\d{2}$/;
        const from = typeof i.date === "string" && iso.test(i.date) ? i.date : todayISO();
        const to = typeof i.end_date === "string" && iso.test(i.end_date) ? i.end_date : undefined;
        if (to && to < from) return { ok: false, reason: "end_date is before date" };
        if (from > todayISO() || (to && to > todayISO())) return { ok: false, reason: "Can't log fatigue for days that haven't happened yet." };
        const f = clampPain(i.fatigue);
        await saveFatigue(sb, userId!, f, from, to);
        actions.push(`Fatigue ${f}/10${to && to !== from ? ` · ${from.slice(5)} to ${to.slice(5)}` : from === todayISO() ? "" : ` · ${from.slice(5)}`}`);
        return { ok: true };
      }
      case "add_pain_area": {
        await addPainArea(sb, userId!, String(i.name), i.primary === true);
        actions.push(`Tracking: ${i.name}`);
        return { ok: true };
      }
      case "propose_workout": {
        const baseName = typeof i.base_workout === "string" ? i.base_workout.trim() : "";
        const base = baseName ? data.workouts.find((w) => w.name === baseName) ?? data.workouts.find((w) => w.name.toLowerCase() === baseName.toLowerCase()) : undefined;
        if (baseName && !base) return { ok: false, reason: `No workout named "${baseName}". Use an exact name from the library, or omit base_workout for a new one.` };
        const blocks = (Array.isArray(i.blocks) ? i.blocks : []).slice(0, 12).map((b: any) => ({
          ...(b.label ? { label: String(b.label).slice(0, 80) } : {}),
          rows: (Array.isArray(b.rows) ? b.rows : []).slice(0, 20).map((r: any) => [String(r.exercise ?? "").slice(0, 80), String(r.sets_reps ?? "").slice(0, 80), String(r.tip ?? "").slice(0, 200)] as [string, string, string]),
        }));
        if (!blocks.length) return { ok: false, reason: "need at least one block of rows" };
        // keep the watch version in step: rebuild only the rows that changed
        const hints: Record<string, GarminHint> = {};
        const badHints: string[] = [];
        for (const b of (Array.isArray(i.blocks) ? i.blocks : []) as any[]) for (const r of (Array.isArray(b?.rows) ? b.rows : [])) {
          const [cat, nm] = String(r?.garmin ?? "").toUpperCase().split("/").map((x) => x.trim());
          if (!cat) continue;
          if (isGarminExercise(cat, nm ?? "")) hints[String(r.exercise)] = { category: cat, name: nm };
          else badHints.push(`${r.exercise}: ${r.garmin}`);
        }
        const { data: stepRows } = await sb.from("workouts").select("id, steps");
        const stepsOf = new Map((stepRows ?? []).map((r: { id: string; steps: GarminStep[] | null }) => [r.id, r.steps ?? []]));
        const garmin = patchSteps(base?.rundown ?? null, blocks, base ? stepsOf.get(base.id) ?? [] : null, [...stepsOf.values()].filter((x) => x.length), hints);
        const garmin_warnings = [...badHints.map((h) => `${h} is not a Garmin exercise`), ...garmin.warnings];
        const admin = data.profile.role === "admin";
        const shared = admin && i.shared === true && (!base || i.save_as === "copy");
        const set = admin && typeof i.set === "string" && i.set.trim() ? i.set.trim().slice(0, 40) : undefined;
        proposals.push({ type: "workout", reason: String(i.reason ?? "").slice(0, 300), base_id: base?.id ?? null, mode: i.save_as === "copy" ? "copy" : "update", name: String(i.name || base?.name || "").slice(0, 60), category: String(i.category || base?.category || "CUSTOM").slice(0, 12).toUpperCase(), notes: String(typeof i.notes === "string" ? i.notes : base?.notes ?? "").slice(0, 1000), blocks, steps: garmin.steps, garmin_warnings, ...(shared ? { shared } : {}), ...(set ? { set } : {}) });
        return { ok: true, note: "Shown to the person as a card. It is NOT saved until they tap Save. Once saved, the Library shows 'Update watch' for it.", ...(garmin_warnings.length ? { garmin_warnings } : {}) };
      }
      case "propose_program": {
        const today = todayISO();
        const kind = i.kind === "event" ? "event" : i.kind === "milestone" ? "milestone" : "ongoing";
        const criteria = parseCriteria(i.criteria);
        if (kind === "milestone" && !criteria.length) return { ok: false, reason: "A milestone needs criteria - how will we know it's done?" };
        const target = typeof i.target_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(i.target_date) ? i.target_date : null;
        if (kind === "event" && !target) return { ok: false, reason: "An event program needs target_date (YYYY-MM-DD). Ask for the date if you don't have it." };
        if (target && target < today) return { ok: false, reason: "That date has passed." };
        const phases = parsePhases(i.phases);
        if (!phases.length) return { ok: false, reason: "Give at least one phase." };
        const sum = phases.reduce((a, x) => a + x.weeks, 0);
        const toDate = target && kind === "event" ? Math.max(1, Math.ceil((Math.round((+new Date(target + "T12:00:00") - +new Date(today + "T12:00:00")) / 86400000) + 1) / 7)) : null;
        const weeks = Number.isInteger(i.weeks) ? Math.max(1, Math.min(52, Number(i.weeks))) : toDate ?? (kind === "event" ? sum : null);
        if (i.activate && toDate && Math.abs(sum - toDate) > 1) return { ok: false, reason: `Starting now, there are ${toDate} weeks until ${target}, but the phases add up to ${sum}. Adjust the phase weeks.` };
        const preferences = parsePrefs(i.preferences);
        const prog: ProgramProposal = {
          type: "program", reason: String(i.reason ?? "").slice(0, 300), title: String(i.title ?? "").slice(0, 60), goal: String(i.goal ?? "").slice(0, 600),
          kind, target_date: target, criteria, weeks: kind === "milestone" ? null : weeks, days_per_week: Number.isInteger(i.days_per_week) ? Number(i.days_per_week) : null, phases, preferences,
          notes: String(i.notes ?? "").slice(0, 600), activate: !!i.activate,
        };
        // week 1 proposed earlier in this turn? fold it in
        const wk = prog.activate ? proposals.findIndex((p) => p.type === "plan" && p.kind === "home") : -1;
        if (wk >= 0) { prog.first_week = { ...(proposals[wk] as PlanProposal), program_week: 1 }; proposals.splice(wk, 1); }
        proposals.push(prog);
        return { ok: true, note: `Shown as a program card${prog.first_week ? " with week 1 bundled in" : prog.activate ? ". Now build week 1 with propose_plan_change (it gets bundled into the card)" : ""}. Nothing is saved until they tap it.` };
      }
      case "propose_program_update": {
        const name = String(i.program ?? "").toLowerCase();
        const prog = data.programs.find((p) => p.title.toLowerCase() === name) ?? data.programs.find((p) => p.title.toLowerCase().includes(name));
        if (!prog) return { ok: false, reason: `No program called "${i.program}". Saved: ${data.programs.map((p) => p.title).join(", ") || "none"}.` };
        const fields = Object.fromEntries(Object.entries(i).filter(([k]) => k !== "program" && k !== "reason"));
        const ch = programChanges(prog, fields, todayISO());
        if ("error" in ch) return { ok: false, reason: ch.error };
        // a second update to the same program in this turn replaces the first
        const prev = proposals.findIndex((p) => p.type === "program_update" && p.program_id === prog.id);
        if (prev >= 0) proposals.splice(prev, 1);
        proposals.push({ type: "program_update", reason: String(i.reason ?? "").slice(0, 300), program_id: prog.id, title: prog.title, ...ch });
        return { ok: true, changes: Object.keys(ch.after), note: "Shown as a before/after card. Nothing is saved until they tap Save." };
      }
      case "set_program_status": {
        const name = String(i.title ?? "").toLowerCase();
        const prog = data.programs.find((p) => p.title.toLowerCase() === name) ?? data.programs.find((p) => p.title.toLowerCase().includes(name));
        if (!prog) return { ok: false, reason: `No program called "${i.title}". Saved: ${data.programs.map((p) => p.title).join(", ") || "none"}.` };
        const status = (["active", "paused", "done", "idea"].includes(String(i.status)) ? i.status : "paused") as ProgramStatus;
        const wasActive = data.programs.find((p) => p.status === "active" && p.id !== prog.id);
        if (status === "active" && wasActive) {
          await sb.from("programs").update({ status: "paused" }).eq("id", wasActive.id);
          await sb.from("programs").update({ resumes_id: wasActive.id }).eq("id", prog.id);
        }
        const restart = status === "active" && (!prog.start_date || prog.status === "done" || prog.status === "idea");
        const done = status === "done" ? { completed_at: new Date().toISOString(), ...(i.outcome ? { outcome: String(i.outcome).slice(0, 600) } : {}) } : {};
        const { error } = await sb.from("programs").update({ status, ...(restart ? { start_date: todayISO() } : {}), ...done }).eq("id", prog.id);
        if (error) throw error;
        actions.push(`${prog.title}: ${status === "active" ? "started" : status === "done" ? "done ✓" : status}`);
        const resumes = status === "done" && prog.resumes_id ? data.programs.find((p) => p.id === prog.resumes_id && p.status === "paused") : undefined;
        if (status === "active") return { ok: true, week: programPosition({ ...prog, status, start_date: restart ? todayISO() : prog.start_date }).week, note: "Offer to build this week's plan for it." };
        if (resumes) return { ok: true, note: `It had paused "${resumes.title}". Offer to resume it (set_program_status active)${data.state.phase === "calm" ? " and to switch from calm-down to build (set_phase)" : ""}.` };
        return { ok: true, ...(status === "done" && data.state.phase === "calm" ? { note: "They're still in the calm phase: offer to switch to build." } : {}) };
      }
      case "set_goals": {
        await setGoals(sb, userId!, String(i.goals ?? ""));
        actions.push("Goals saved");
        return { ok: true };
      }
      case "add_trip": {
        const iso = /^\d{4}-\d{2}-\d{2}$/;
        const a = String(i.start_date ?? ""), b = String(i.end_date ?? "");
        if (!iso.test(a) || !iso.test(b) || b < a) return { ok: false, reason: "need a start and end date (yyyy-mm-dd), end not before start" };
        const { error } = await sb.from("trips").insert({ user_id: userId!, place: String(i.place ?? "").slice(0, 80), start_date: a, end_date: b, gear: i.gear === "gym" ? "gym" : "bodyweight", jog: !!i.jog, notes: String(i.notes ?? "").slice(0, 300) });
        if (error) return { ok: false, reason: "Trips need a database update (migration 0014)." };
        actions.push(`Trip saved: ${String(i.place ?? "trip")} ${a} to ${b}`);
        return { ok: true };
      }
      case "log_weight": {
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(i.date ?? "")) ? String(i.date) : todayISO();
        const w = Number(i.weight_lb);
        if (w > 0 && w < 1000) {
          const { error } = await sb.from("weight_log").upsert({ user_id: userId!, date, weight_lb: Math.round(w * 10) / 10 }, { onConflict: "user_id,date" });
          if (error) return { ok: false, reason: "Weight tracking needs a database update (migration 0013)." };
          actions.push(`Weight ${Math.round(w * 10) / 10} lb logged`);
        }
        const patch: Record<string, unknown> = {};
        if (Number(i.target_weight_lb) > 0) patch.target_weight_lb = Number(i.target_weight_lb);
        if (typeof i.interests === "string") patch.interests = i.interests.slice(0, 600);
        if (Object.keys(patch).length) {
          const { error } = await sb.from("profiles").update(patch).eq("id", userId!);
          if (error) return { ok: false, reason: "Profile fields need a database update (migration 0013)." };
          actions.push("Profile updated");
        }
        return { ok: true };
      }
      case "save_intro": {
        const intro: Intro = {};
        for (const k of INTRO_FIELDS) if (typeof i[k] === "string" && String(i[k]).trim()) intro[k] = String(i[k]);
        const done = i.done !== false;
        await saveIntro(sb, userId!, intro, data.profile.intro ?? {}, done);
        if (done) actions.push("Intro saved");
        return { ok: true, note: done ? "Saved to their profile. Now set their workout sets and propose the program with week 1." : "Saved so far. Keep going." };
      }
      case "set_library_sets": {
        const sets = normalizeSets(i.sets, data.workouts);
        const asked = Array.isArray(i.sets) ? i.sets.length : 0;
        if (asked && !sets && asked < sharedSets(data.workouts).length) return { ok: false, reason: `No such sets. There are: ${sharedSets(data.workouts).map((x) => x.name).join(", ")}.` };
        await setLibrarySets(sb, userId!, sets);
        actions.push(sets ? `Workout sets: ${sets.join(", ")}` : "Workout sets: all");
        return { ok: true };
      }
      case "review_training": {
        const days = Math.max(1, Math.min(180, Number(i.days) || 7));
        return digest(data, days);
      }
      case "propose_plan_change": {
        const bundled: WorkoutProposal[] = [];
        const bundledFrom: string[] = []; // earlier cards (open) that this plan now includes
        const { items, missing } = await resolveItems(i.items, bundled, bundledFrom);
        if (missing.length) return { ok: false, reason: `These workouts don't exist yet: ${[...new Set(missing)].join(", ")}. Propose each with propose_workout first (no base_workout), then name it here.` };
        if (!items.length) return { ok: false, reason: "need at least one item" };
        const planKind = i.kind === "travel" ? "travel" : "home";
        const today = todayISO();
        // Sunday: "plan my week" is usually next week, so the coach has to say which. Next week is never filled with this week's sessions
        const sunday = new Date(today + "T12:00:00").getDay() === 0;
        if (planKind === "home" && sunday && i.week !== "this" && i.week !== "next") return { ok: false, reason: `Today is Sunday ${today}. Call again with week "this" (the week ending today) or "next" (starting tomorrow). If they said "this week" or "my week" on a Sunday, they most likely mean next week - ask if unsure.` };
        if (planKind === "home" && i.week === "next") {
          const monday = addDays(mondayOf(today), 7);
          const ap = activeProgram(data);
          if (ap) {
            // a program's next week is a planned week: it starts by itself on Monday, this week's plan is untouched
            const pos = programPosition(ap);
            if (!data.weekPlansReady) return { ok: false, reason: "Planning next week ahead needs a database update (migration 0009) that hasn't been applied yet. Tell the person." };
            if (pos.totalWeeks != null && pos.week + 1 > pos.totalWeeks) return { ok: false, reason: `The "${ap.title}" program ends this week (week ${pos.week} of ${pos.totalWeeks}), so there's no program week next. Talk about what comes after it.` };
            for (const b of bundled) { const k = proposals.indexOf(b); if (k >= 0) proposals.splice(k, 1); }
            const earlier = proposals.findIndex((p) => p.type === "program_weeks");
            if (earlier >= 0) proposals.splice(earlier, 1); // one card per turn
            proposals.push({ type: "program_weeks", reason: String(i.reason ?? "").slice(0, 400), mode: "plan_ahead", program_id: ap.id, title: ap.title, weeks: [{ week: pos.week + 1, items }], ...(bundled.length ? { new_workouts: bundled, bundled_from: bundledFrom } : {}) });
            return { ok: true, note: `Shown as a planned week ${pos.week + 1} of "${ap.title}" (starts Monday ${monday} by itself; this week's plan is untouched). NOT saved until they tap Save.` };
          }
          for (const b of bundled) { const k = proposals.indexOf(b); if (k >= 0) proposals.splice(k, 1); }
          proposals.push({ type: "plan", reason: String(i.reason ?? "").slice(0, 300), kind: "home", items, starts_on: monday, ...(bundled.length ? { new_workouts: bundled, bundled_from: bundledFrom } : {}) });
          return { ok: true, note: `Shown as next week's plan, starting Monday ${monday}: this week's sessions never count toward it. NOT saved until they tap Save; once saved it replaces the current plan.` };
        }
        // the bundled workouts live on the plan card now, not as separate cards
        for (const b of bundled) { const k = proposals.indexOf(b); if (k >= 0) proposals.splice(k, 1); }
        const plan: PlanProposal = { type: "plan", reason: String(i.reason ?? "").slice(0, 300), kind: planKind, items, ...(bundled.length ? { new_workouts: bundled, bundled_from: bundledFrom } : {}) };
        // week 1 of a program proposed in this turn: it rides on the program card (it starts today, so only today's sessions are its own)
        const prog = planKind === "home" ? proposals.find((p): p is ProgramProposal => p.type === "program" && p.activate && !p.first_week) : undefined;
        // otherwise a home plan belongs to the active program's current week
        const ap = planKind === "home" && !prog ? activeProgram(data) : undefined;
        if (ap) { plan.program_id = ap.id; plan.program_week = programPosition(ap).week; }
        // this week's days that are already done show what was logged, not the old plan's item
        const from = prog ? today : planWindow({ kind: "home", program_id: plan.program_id, program_week: plan.program_week }, today, data.programs).from;
        const restated = planKind === "home" ? restateDoneDays(items, data.log, data.workouts, today, from) : { items, changed: [] as string[] };
        plan.items = restated.items;
        const same = restated.changed.length ? ` ${restated.changed.join(", ")} now show what they actually logged those days (the old plan's items there were replaced) - say so in a few words.` : "";
        if (prog) {
          prog.first_week = { ...plan, program_week: 1 };
          return { ok: true, note: `Bundled into the "${prog.title}" program card as week 1. Nothing is saved until they tap Start.${same}` };
        }
        proposals.push(plan);
        return { ok: true, note: `Shown to the person as one card${bundled.length ? ` with ${bundled.length} new workout(s) bundled in` : ""}${ap ? ` (week ${plan.program_week} of "${ap.title}")` : ""}. It is NOT saved until they tap Save.${same}` };
      }
      case "propose_program_weeks": {
        const ap = activeProgram(data);
        if (!ap) return { ok: false, reason: "There's no active program. Start or resume one first." };
        if (!data.weekPlansReady) return { ok: false, reason: "Planning ahead needs a database update (migration 0009) that hasn't been applied yet. Tell the person." };
        const pos = programPosition(ap);
        const last = pos.totalWeeks ?? pos.week + 8;
        const rawWeeks = (Array.isArray(i.weeks) ? i.weeks : []).slice(0, 12) as { week?: unknown; items?: unknown }[];
        const bad = rawWeeks.map((w) => Number(w.week)).filter((n) => !Number.isInteger(n) || n <= pos.week || n > last);
        if (bad.length) return { ok: false, reason: `Weeks must be after the current week (${pos.week}) and at most ${last}. Got ${bad.join(", ")}. To change the current week use propose_plan_change.` };
        if (!rawWeeks.length) return { ok: false, reason: "need at least one week" };
        const bundled: WorkoutProposal[] = [];
        const bundledFrom: string[] = [];
        const missing: string[] = [];
        const weeks: ProgramWeeksProposal["weeks"] = [];
        for (const w of rawWeeks) {
          const r = await resolveItems(w.items, bundled, bundledFrom);
          missing.push(...r.missing);
          if (!r.items.length) return { ok: false, reason: `Week ${w.week} has no days. Give each week its full plan.` };
          if (weeks.some((x) => x.week === Number(w.week))) continue; // one plan per week
          weeks.push({ week: Number(w.week), items: r.items });
        }
        if (missing.length) return { ok: false, reason: `These workouts don't exist yet: ${[...new Set(missing)].join(", ")}. Propose each with propose_workout first (no base_workout), then name it here.` };
        weeks.sort((a, b) => a.week - b.week);
        for (const b of bundled) { const k = proposals.indexOf(b); if (k >= 0) proposals.splice(k, 1); }
        const earlier = proposals.findIndex((p) => p.type === "program_weeks");
        if (earlier >= 0) proposals.splice(earlier, 1); // one card per turn
        proposals.push({
          type: "program_weeks", reason: String(i.reason ?? "").slice(0, 400), mode: i.mode === "replan" ? "replan" : "plan_ahead",
          program_id: ap.id, title: ap.title, weeks, ...(bundled.length ? { new_workouts: bundled, bundled_from: bundledFrom } : {}),
        });
        return { ok: true, note: `Shown as one card with ${weeks.length} week${weeks.length === 1 ? "" : "s"} (${weeks.map((w) => w.week).join(", ")})${bundled.length ? ` and ${bundled.length} new workout(s) bundled in` : ""}. They are NOT saved until the person taps Save; once saved, each week starts by itself when it arrives. The current week's plan is untouched.` };
      }
      case "set_phase":
        await setPhase(sb, data.state, i.phase === "build" ? "build" : "calm");
        actions.push(`Phase: ${i.phase === "build" ? "build" : "calm-down"}`);
        return { ok: true };
      case "set_travel":
        await setTravel(sb, data.state, !!i.on);
        actions.push(i.on ? "Travel mode on" : "Back to the home plan");
        return { ok: true };
      case "skip_up_next": {
        const t = await skipUpNext(sb, data);
        if (t) actions.push(`Skipped: ${t}`);
        return t ? { ok: true } : { ok: false, reason: "nothing to skip" };
      }
      case "start_next_week":
        await startNextWeek(sb, data.state);
        actions.push("New week started");
        return { ok: true };
      default:
        return { ok: false, reason: "unknown tool" };
    }
  }

  const messages: Anthropic.MessageParam[] = history.map((m) => ({ role: m.role, content: m.content }));
  try {
    let text = "";
    const quick = userText.startsWith(QUICK_PREFIX.refresh) ? "refresh" : isQuickMessage(userText) ? "start" : null;
    const maxTurns = needsIntro(data.profile) || quick ? 14 : 8; // the intro ends by designing a whole starter set
    for (let turn = 0; turn < maxTurns; turn++) {
      const res = await anthropic.messages.create({
        model: MODEL,
        max_tokens: 16000,
        system: [
          { type: "text", text: libraryText(data), cache_control: { type: "ephemeral" } },
          { type: "text", text: systemPrompt(data, quick) + (topic ? `\n\nThis conversation is filed under the topic "${topic.title}"${topic.summary ? ` (${topic.summary})` : ""}. The person is continuing an ongoing discussion about it: build on what was said earlier here, and stay on this topic unless they move on.` : "") },
        ],
        tools: TOOLS,
        messages,
        output_config: { effort: "medium" },
      });
      if (res.stop_reason === "refusal") return NextResponse.json({ rows: [{ id: `r${Date.now()}`, role: "assistant", content: "I can't help with that one.", proposal: null, proposal_status: null, created_at: stamp(1) }] });
      text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
      if (res.stop_reason !== "tool_use") break;
      messages.push({ role: "assistant", content: res.content });
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const b of res.content) {
        if (b.type !== "tool_use") continue;
        try {
          results.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(await runTool(b.name, b.input as Input)) });
        } catch (e) {
          results.push({ type: "tool_result", tool_use_id: b.id, is_error: true, content: e instanceof Error ? e.message : "failed" });
        }
        data = await loadAll(sb, userId); // fresh state for the next tool / turn
      }
      messages.push({ role: "user", content: results });
    }
    const reply = text || "Done.";
    const toInsert = [
      ...actions.map((a) => ({ role: "act", content: a })),
      { role: "assistant", content: reply },
      ...proposals.map((p) => ({ role: "assistant", content: "", proposal: p, proposal_status: "open" })),
    ].map((r, i) => ({ user_id: userId, ...r, created_at: stamp(i + 1), ...tcol }));
    const { data: rows } = await sb.from("coach_messages").insert(toInsert).select("id, role, content, proposal, proposal_status, created_at");
    if (topic) await sb.from("coach_topics").update({ updated_at: new Date().toISOString() }).eq("id", topic.id);
    if (threadId) await sb.from("coach_threads").update({ updated_at: new Date().toISOString() }).eq("id", threadId);
    return NextResponse.json({ rows: rows ?? [], thread_id: threadId });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ error: "Too many messages at once. Give it a minute." }, { status: 429 });
    console.error("chat failed", e);
    return NextResponse.json({ error: "Couldn't reach the coach. Try again." }, { status: 502 });
  }
}
