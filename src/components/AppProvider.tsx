"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { saveQuickIntro, adoptDraftWeek, canResumeTravel, creditUpNext, loadAll, logEntries, markDone, patchState, saveWeekDrafts, setTravel, writeLivePlan, writeRow } from "@/lib/actions";
import { programPosition } from "@/lib/programs";
import { weekToStart } from "@/lib/programWeeks";
import { RESORT, deviceTz, inPlanWindow, planCatchUp, todayISO, userTz } from "@/lib/rules";
import { workoutSaveTarget, type PlanProposal, type Proposal, type WorkoutProposal } from "@/lib/proposals";
import type { AppData, PlanItem, TravelInfo } from "@/lib/types";
import LogSheet, { type SheetSpec } from "./LogSheet";
import TravelSheet from "./TravelSheet";
import IntroSheet, { type IntroMode } from "./IntroSheet";
import { quickMessage, type QuickAnswers } from "@/lib/quickIntro";
import CoachDrawer from "./CoachDrawer";

export type PageMeta = { title?: string; coach?: string };
type Outbox = { id: number; text: string; send: boolean; hints?: string[] } | null;
type Ctx = {
  data: AppData;
  sb: SupabaseClient;
  uid: string;
  today: string;
  status: string;
  setStatus: (s: string) => void;
  /** Do a write, then refresh. Pass `optimistic` to show the change instantly; a failed write puts the real data back. */
  run: (fn: () => Promise<unknown>, fail?: string, optimistic?: (d: AppData) => AppData) => Promise<boolean>;
  openLog: (s: SheetSpec) => void;
  openTravel: () => void;
  /** The quick intro form ("start" = first time or picking it up; "refresh" = goals or week changed). */
  openIntro: (mode?: IntroMode) => void;
  saveProposal: (p: Proposal) => Promise<boolean>;
  /** Open the coach pane and send a message (send=false just pre-fills the box). */
  askCoach: (text: string, send?: boolean) => void;
  /** Open the coach with a few suggestion pills (tap one to ask). Nothing is sent. */
  suggestCoach: (hints: string[]) => void;
  /** what the current page is called (shown in the top bar) and what its Ask coach button should suggest */
  page: PageMeta;
  setPage: (p: PageMeta) => void;
  coachOpen: boolean;
  setCoachOpen: (o: boolean) => void;
  outbox: Outbox;
  clearOutbox: () => void;
};

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
};

const programError = (e: { message?: string }) =>
  new Error(/programs|program_id/.test(e?.message ?? "") ? "Goal programs need a database update (migration 0007) first." : e?.message ?? "Couldn't save");
const writeWorkout = (sb: SupabaseClient, row: Record<string, unknown>, id?: string) => writeRow(sb, "workouts", row, id);

export default function AppProvider({ initial, children }: { initial: AppData; children: React.ReactNode }) {
  const sb = useMemo(() => createClient(), []);
  const [data, setData] = useState(initial);
  const [status, setStatus] = useState("");
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [travelSheet, setTravelSheet] = useState(false);
  const [introSheet, setIntroSheet] = useState<IntroMode | null>(null);
  const [outbox, setOutbox] = useState<Outbox>(null);
  const [coachOpen, setCoachOpen] = useState(false);
  const [page, setPage] = useState<PageMeta>({});
  const uid = initial.state.user_id;
  // "today" follows the Profile's time zone when one is set, else this device's (browser only: the server sets its own per request)
  if (typeof window !== "undefined") userTz.get = () => data.profile.time_zone;
  const today = todayISO();
  // tell the server this device's time zone, for when the Profile has none (src/lib/requestTz.ts)
  useEffect(() => {
    const tz = deviceTz();
    if (tz) document.cookie = `tz=${encodeURIComponent(tz)}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  const run = useCallback(async (fn: () => Promise<unknown>, fail = "Couldn't save that. Try again.", optimistic?: (d: AppData) => AppData) => {
    setStatus("");
    if (optimistic) setData(optimistic);
    try {
      await fn();
      setData(await loadAll(sb, uid));
      return true;
    } catch (e) {
      console.error("save failed:", e);
      if (optimistic) { try { setData(await loadAll(sb, uid)); } catch { /* keep what we have */ } }
      // a missing database update is worth saying plainly
      setStatus(e instanceof Error && /migration/.test(e.message) ? e.message : fail);
      return false;
    }
  }, [sb, uid]);

  // the coach tools change data on the server (log, pain, plan state): refresh when it says so
  useEffect(() => {
    const h = () => void run(async () => {});
    window.addEventListener("cairn:reload", h);
    return () => window.removeEventListener("cairn:reload", h);
  }, [run]);

  const askCoach = useCallback((text: string, send = true) => {
    setOutbox({ id: Date.now(), text, send });
    setCoachOpen(true);
  }, []);
  const suggestCoach = useCallback((hints: string[]) => {
    setOutbox({ id: Date.now(), text: "", send: false, hints });
    setCoachOpen(true);
  }, []);

  const saveProposal = useCallback((p: Proposal) => run(async () => {
    const { workouts, plans } = data;
    if (p.type === "workout") {
      const target = workoutSaveTarget(p, data);
      if (target === "update_own" || target === "update_shared") {
        // RLS also enforces this: shared rows are admin-only
        await writeWorkout(sb, { name: p.name, category: p.category, rundown: p.blocks, ...(p.steps ? { steps: p.steps } : {}), notes: p.notes, change_note: p.reason, updated_by: uid, ...(target === "update_shared" && p.set ? { collection: p.set } : {}) }, p.base_id!);
      } else {
        const row = await newWorkout(p);
        if (target === "fork") {
          // member changed a shared workout: point their own plans at the new private version
          for (const pl of plans.filter((x) => x.owner_id === uid && x.items.some((i) => i.workout_ids.includes(p.base_id!)))) {
            const items = pl.items.map((i) => ({ ...i, workout_ids: i.workout_ids.map((id) => (id === p.base_id ? row.id : id)) }));
            const { error: e2 } = await sb.from("plans").update({ items }).eq("id", pl.id);
            if (e2) throw e2;
          }
        }
      }
    } else if (p.type === "plan") {
      await savePlan(p);
    } else if (p.type === "program_weeks") {
      // drafts for later weeks: never the plan being followed now
      const prog = data.programs.find((x) => x.id === p.program_id);
      if (!prog) throw new Error("That program isn't here any more.");
      if (!data.weekPlansReady) throw new Error("Planning ahead needs a database update (migration 0009) first.");
      const ids = await createWorkouts(p.new_workouts);
      const { saved } = await saveWeekDrafts(sb, uid, prog.id, p.weeks.map((w) => ({ week: w.week, items: remap(w.items, ids) })), { currentWeek: programPosition(prog, todayISO()).week, note: p.reason });
      if (!saved.length) throw new Error("Those weeks have already started, so nothing was saved.");
    } else if (p.type === "program_update") {
      // in place: start date and progress are untouched
      await writeRow(sb, "programs", { ...p.after }, p.program_id).catch((e) => { throw programError(e); });
    } else {
      // a goal program: one active at a time, so starting this one pauses the current one
      const today = todayISO();
      const current = data.programs.find((x) => x.status === "active");
      if (p.activate && current) {
        const { error } = await sb.from("programs").update({ status: "paused" }).eq("id", current.id);
        if (error) throw programError(error);
      }
      const row = await writeRow(sb, "programs", {
        user_id: uid, title: p.title, goal: p.goal, kind: p.kind, target_date: p.target_date, criteria: p.criteria ?? [], resumes_id: p.activate ? current?.id ?? null : null, weeks: p.weeks, days_per_week: p.days_per_week,
        phases: p.phases, preferences: p.preferences, notes: p.notes, status: p.activate ? "active" : "idea", start_date: p.activate ? today : null,
      }).catch((e) => { throw programError(e); });
      if (p.activate && p.first_week) await savePlan({ ...p.first_week, program_id: row.id, program_week: 1 });
    }

    /** workouts designed for a plan are saved first (as this person's own); returns "new:<name>" -> real id */
    async function createWorkouts(list: WorkoutProposal[] | undefined) {
      const ids = new Map<string, string>();
      for (const w of list ?? []) ids.set(`new:${w.name}`, (await newWorkout(w)).id);
      return ids;
    }
    /** a brand new workout: this person's own, or (admin, shared: true) the shared library's, in its set. Names stay unique where it lands. */
    async function newWorkout(w: WorkoutProposal) {
      const shared = !!w.shared && data.profile.role === "admin";
      const owner = shared ? null : uid;
      let name = w.name;
      for (let n = 2; workouts.some((x) => x.owner_id === owner && x.name === name); n++) name = `${w.name} (${n})`;
      return writeWorkout(sb, { owner_id: owner, name, category: w.category, steps: w.steps ?? [], rundown: w.blocks, notes: w.notes, change_note: w.reason, updated_by: uid, ...(w.set ? { collection: w.set } : {}) }); // writeRow drops collection if 0015 isn't applied
    }
    /** swap "new:<name>" ids for the real ids of the workouts just created (a function declaration: it's used above, before this point) */
    function remap(items: PlanItem[], ids: Map<string, string>): PlanItem[] {
      return items.map((it) => ({ ...it, workout_ids: it.workout_ids.map((id) => ids.get(id) ?? id).filter((id) => !id.startsWith("new:")) }));
    }

    async function savePlan(p: PlanProposal) {
      const ids = await createWorkouts(p.new_workouts);
      await writeLivePlan(sb, uid, { existing: plans.find((pl) => pl.kind === p.kind), kind: p.kind, items: remap(p.items, ids), program_id: p.program_id, program_week: p.program_week, starts_on: p.starts_on ?? null, note: p.reason });
    }
  }), [data, run, sb, uid]);

  async function startTravel(info: TravelInfo) {
    const ok = await run(() => setTravel(sb, data.state, true, info));
    setTravelSheet(false);
    if (!ok) return;
    const gear = info.gear === "gym" ? "a hotel gym" : "bodyweight only (no gym)";
    askCoach(`I'm traveling${info.returns ? ` until ${info.returns}` : ""}. I have ${gear}${info.jog ? " and want to fit in some jogging" : ""}. Can you set up my travel plan?`);
  }

  const openIntro = useCallback((mode: IntroMode = "start") => setIntroSheet(mode), []);
  async function sendIntro(mode: IntroMode, a: QuickAnswers) {
    const ok = await run(() => saveQuickIntro(sb, uid, data.profile.intro ?? {}, a, data.profile.onboarded_at === null));
    if (!ok) return;
    setIntroSheet(null);
    askCoach(quickMessage(a, mode));
  }

  /** Traveling: back within a few days of switching home just continues that trip; otherwise ask about the new one. */
  const openTravel = useCallback(() => {
    if (canResumeTravel(data.state)) {
      void run(() => setTravel(sb, data.state, true)).then((ok) => ok && setStatus("Back to your trip - picking up the travel set where you left off."));
    } else setTravelSheet(true);
  }, [data.state, run, sb]);

  // a week planned ahead becomes the plan by itself when it arrives (after the trip, if traveling): no tap needed
  const started = useRef<string | null>(null);
  useEffect(() => {
    const due = weekToStart(data, today);
    if (!due) return;
    const key = `${due.program.id}|${due.week}`;
    if (started.current === key) return; // once per week per session, even if the save fails
    started.current = key;
    void run(() => adoptDraftWeek(sb, data, due.program, due.week), "Couldn't start this week's plan. Pull to refresh to try again.")
      .then((ok) => ok && setStatus(`Week ${due.week} of ${due.program.title} started - it's your plan now.`));
  }, [data, today, run, sb]);

  // sessions logged since the plan was saved tick their plan items (and step past a missed day), so Up next never
  // stays stuck on a day you didn't do
  const caught = useRef<string | null>(null);
  useEffect(() => {
    const marks = planCatchUp(data, today);
    if (!marks) return;
    const key = JSON.stringify(marks);
    if (caught.current === key) return; // once per change per session, even if the save fails
    caught.current = key;
    const st = data.state;
    // null = a mark to clear (a session from outside the plan's week had ticked it)
    const merge = (prev: Record<string, string> | null | undefined) =>
      Object.fromEntries(Object.entries({ ...(prev ?? {}), ...marks }).filter((kv): kv is [string, string] => kv[1] != null));
    void run(() => patchState(sb, st.user_id, st.travel ? { travel_done: merge(st.travel_done) } : { done: merge(st.done) }), "Couldn't update your plan. Pull to refresh to try again.");
  }, [data, today, run, sb]);

  const value: Ctx = { data, sb, uid, today, status, setStatus, run, openLog: setSheet, openTravel, openIntro, saveProposal, askCoach, suggestCoach, page, setPage, coachOpen, setCoachOpen, outbox, clearOutbox: () => setOutbox(null) };

  return (
    <AppCtx.Provider value={value}>
      {children}
      <CoachDrawer />
      {introSheet && <IntroSheet profile={data.profile} mode={introSheet} onClose={() => setIntroSheet(null)} onSend={(a) => sendIntro(introSheet, a)} />}
      {travelSheet && <TravelSheet onClose={() => setTravelSheet(false)} onStart={startTravel} />}
      {sheet && (
        <LogSheet
          sheet={sheet}
          options={[...data.workouts.map((w) => w.name), "Tour", RESORT, "Run", "Bike", "Hike", "Other"]}
          onClose={() => setSheet(null)}
          onSave={async (v) => {
            const ok = await run(async () => {
              await logEntries(sb, data, v.whats.map((what) => ({ what, date: v.date, pain_during: v.pain, feel: v.feel, notes: v.notes, vert_ft: what === "Tour" ? v.vert : null })));
              // logged from Up next: that item is done. Logged any other way: it still counts if it's what's up next
              // either way, only a session from the plan's own week counts (inPlanWindow)
              const day = v.date ?? today;
              if (sheet.itemKey && inPlanWindow(data, day)) await markDone(sb, data.state, sheet.itemKey, day);
              else if (!sheet.itemKey) await creditUpNext(sb, data, v.whats, day);
            }, "Couldn't save. Check your connection and tap Save again.");
            if (ok) setSheet(null);
            return ok;
          }}
        />
      )}
    </AppCtx.Provider>
  );
}
