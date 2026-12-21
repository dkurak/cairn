"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { needsIntro } from "@/lib/sets";
import { useApp } from "./AppProvider";
import QuickCheck from "./QuickCheck";
import { WatchLine } from "./WatchLine";
import Recap from "./Recap";
import { ProgramWeekBanner } from "./Programs";
import { WorkoutRundowns } from "./WorkoutTile";
import RecentList from "./RecentList";
import FeelPill, { VertPill } from "./FeelPill";
import ProgramNudge from "./ProgramNudge";
import ProgramAhead from "./ProgramAhead";
import { TripBanner } from "./Trips";
import { gearLabel, tripOn } from "@/lib/trips";
import { LogShortcuts, PainChip as Chip, SectionCard, usePageMeta } from "./ui";
import { parseISO as parse, weekday as dow, shortDate as md } from "@/lib/format";
import { deleteEntry, setPhase, skipUpNext, startNextWeek, updateEntry } from "@/lib/actions";
import { firstTrackedDay } from "@/lib/stats";
import { activeProgram, programPosition, weekRange } from "@/lib/programs";
import { storedWeek } from "@/lib/programWeeks";
import { activePlan, addDays, checksFor, defaultWorkoutName, greenLight, itemWorkoutIds, painClass, placeItems, primaryArea, projectedItems, sortedLog, tours, upNext, waitingFor } from "@/lib/rules";
import { optEntry, optEntryGone, optPhase } from "@/lib/optimistic";

const first = (t: string) => t.replace(/ .*/, "");

/** One layout for every day: past, today and future. Only the contents change. */
export default function DayView({ date }: { date: string }) {
  const { data, sb, today, run, openLog, askCoach, suggestCoach } = useApp();
  const { state, workouts, log, areas, checks } = data;
  const [editingId, setEditingId] = useState<string | null>(null);
  const stripRef = useRef<HTMLElement>(null);

  const dowName = (d: string) => parse(d).toLocaleDateString("en-US", { weekday: "short" }).toLowerCase();
  const isToday = date === today;
  const isPast = date < today;
  const isFuture = date > today;
  const hrefFor = (d: string) => (d === today ? "/" : `/day/${d}`);
  const wById = (id: string) => workouts.find((w) => w.id === id);

  const next = upNext(data);
  const prog = activeProgram(data);
  const plan = activePlan(data);
  const programTag = prog && plan?.program_id === prog.id && plan.program_week ? ` · ${prog.title} wk ${plan.program_week}` : "";
  const projected = projectedItems(data);
  const hasItem = next.type === "calm" || next.type === "item";
  const todayWorkouts = hasItem ? itemWorkoutIds(next.item, workouts, log).map(wById) : [];
  const todayTitle = next.type === "item" && next.item.cycle && todayWorkouts[0] ? todayWorkouts[0].name : hasItem ? next.item.title : "";
  const entriesOn = (d: string) => sortedLog(log).filter((e) => e.date === d);
  // one plan item a day: once anything is logged today you're done, and Up next moves to tomorrow
  const todayEntries = entriesOn(today);
  /** the library workouts behind a day's log entries (by id, else by name), so what you did stays on screen */
  const workoutsOf = (es: typeof todayEntries) => es.map((e) => workouts.find((w) => w.id === e.workout_id) ?? workouts.find((w) => w.name === e.what)).filter((w, i, a): w is NonNullable<typeof w> => !!w && a.indexOf(w) === i);
  const doneWorkouts = workoutsOf(todayEntries);
  const doneToday = todayEntries.length > 0;
  // Up next written for a later day ("Sat 12/5" on a Friday): today is free, and the item waits for its day
  const waitDay = !doneToday && next.type === "item" ? waitingFor(next.item, today) : null;
  const upcoming = (doneToday || waitDay) && next.type === "item" ? [next.item, ...projected] : projected;
  /** the days ahead, each with its plan item: an item written for a day sits on that day (the strip used to just count days) */
  const placed = placeItems(upcoming, today);
  const nextPlaced = [...placed.keys()].sort()[0];
  /**
   * A day in a later program week that has a plan written ahead: that week's day (by its weekday label, else its place
   * in the week). While traveling, the travel set holds until the return date; later weeks take over from that day
   * (no return date = still traveling, so the travel set carries on until you switch to At home).
   */
  const back = state.travel ? state.travel_info?.returns : undefined;
  const weekRowAt = (d: string) => {
    if (!prog || d <= today) return undefined;
    if (state.travel && (!back || d < back)) return undefined;
    const pos = programPosition(prog, today);
    for (let w = pos.week + 1; w <= pos.week + 12; w++) {
      const r = weekRange(prog, w);
      if (!r || d < r.start) return undefined;
      if (d > r.end) continue;
      const row = storedWeek(data, prog.id, w);
      const items = row?.items ?? [];
      const dow = dowName(d);
      const item = items.find((i) => i.day.trim().slice(0, 3).toLowerCase() === dow) ?? items[Math.round((+parse(d) - +parse(r.start)) / 86400000)];
      return item ? { item, draft: (row?.status ?? "live") === "draft" } : undefined;
    }
    return undefined;
  };
  const draftedAt = (d: string) => weekRowAt(d)?.item;
  const plannedAt = (d: string) => draftedAt(d) ?? placed.get(d);
  const plannedItem = isFuture ? plannedAt(date) : undefined;
  const dayEntries = entriesOn(date);
  const firstDay = firstTrackedDay(data);
  const tracked = (d: string) => !!firstDay && d >= firstDay; // days before the first tracked day are just empty

  type Kind = "workout" | "tour" | "rest" | "none";
  /** what kind of day: drives the caption and the tile styling */
  const kindOf = (d: string): Kind => {
    if (d === today && !doneToday && waitDay) return "rest";
    if (d === today && !doneToday) return next.type === "item" || next.type === "calm" ? (next.item.kind === "rest" ? "rest" : next.item.kind === "tour" ? "tour" : "workout") : "none";
    if (d <= today) {
      const es = entriesOn(d);
      if (es.some((e) => e.kind === "tour")) return "tour";
      if (es.some((e) => e.kind === "workout")) return "workout";
      return tracked(d) ? "rest" : "none"; // rest entries and untracked-gap days are rest days
    }
    const it = plannedAt(d);
    return it ? (it.kind === "rest" ? "rest" : it.kind === "tour" ? "tour" : "workout") : "none";
  };
  /** the day a program is aiming at (an event's date): it gets its own tile and a star in the strip */
  const goalOn = (d: string) => data.programs.find((x) => x.target_date === d && (x.status === "active" || x.status === "paused"));
  const goalProg = goalOn(date);
  /** everything trained that day, in the order it was logged: "Resort+EZ4" */
  const didOn = (d: string) => [...new Set(entriesOn(d).filter((e) => e.kind !== "rest").reverse().map((e) => first(e.what)))].join("+");
  const caption = (d: string) => {
    if (goalOn(d) && d > today) return "★ Goal";
    if (d === today && doneToday) return `✓ ${didOn(d) || "Rest"}`;
    if (d === today) return waitDay ? "Free" : todayTitle ? first(todayTitle) : "-";
    if (d < today) { const did = didOn(d); return did ? `✓ ${did}` : kindOf(d) === "rest" ? "Rest" : "-"; }
    const it = plannedAt(d);
    if (!it) return "-";
    return it.cycle ? first(itemWorkoutIds(it, workouts, log).map(wById)[0]?.name ?? it.title) : first(it.title);
  };
  // the selected day sits in the middle, so the day before and after are always one tap away (even on a Sunday)
  const window7 = [-3, -2, -1, 0, 1, 2, 3].map((n) => addDays(date, n));
  /** a day you trained: green. Rest days stay grey. */
  const trained = (d: string) => d <= today && entriesOn(d).some((e) => e.kind === "workout" || e.kind === "tour");


  const touring = !!plan?.items.some((i) => i.kind === "tour");
  // the tour green light only matters when a tour is close: up next today, or in the next 2 days (never while traveling)
  const soon = [...(!doneToday && !waitDay && (next.type === "item" || next.type === "calm") ? [next.item] : []), ...[1, 2].map((k) => plannedAt(addDays(today, k))).filter((x): x is NonNullable<typeof x> => !!x)];
  const tourSoon = !state.travel && soon.some((i) => i.kind === "tour");
  const gl = isToday && tourSoon ? greenLight(state, log, touring) : null;
  const primary = primaryArea(areas);
  const lastTour = tours(log)[0];
  const afterTourHint = isToday && primary && lastTour && lastTour.pain_next_am == null && lastTour.date < today && !checksFor(checks, primary.id).some((c) => c.date === today)
    ? `Morning after your ${md(lastTour.date)} tour: your ${primary.name} number decides your next tour.` : null;

  function doNext() {
    if (!hasItem) return;
    const it = next.item;
    const names = todayWorkouts.map((w) => w?.name ?? "").filter(Boolean);
    if (next.type === "calm") return openLog({ whats: names });
    if (it.kind === "rest") return openLog({ itemKey: it.key, whats: ["Rest"], rest: true });
    if (it.kind === "tour") return openLog({ itemKey: it.key, whats: ["Tour"] });
    openLog({ itemKey: it.key, whats: names.length ? names : [it.title] });
  }

  const loggedWorkouts = workoutsOf(dayEntries);
  /** the end of a workout card: change it with the coach (suggestion pills, nothing sent) and log something else */
  const changePills = (title: string) => [`Make ${title} easier`, `Make ${title} shorter`, `Swap an exercise in ${title}`, `Something hurts - adjust ${title}`];
  const CardFoot = ({ title }: { title?: string }) => (
    <div className="cardfoot">
      {title && <button className="link" onClick={() => suggestCoach(changePills(title))}>Change this workout with the coach</button>}
      <LogShortcuts inline />
    </div>
  );
  usePageMeta("Today", isToday ? "What should I focus on today?" : `Can we talk about ${parse(date).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}?`);
  const head = isToday ? "Today" : parse(date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }); // "Mon, Nov 30": keeps the header on one line

  return (
    <div className="page">
      <div className="page-head">
        <div className="row gap-6">
          <Link href={hrefFor(addDays(date, -1))} className="iconlink" aria-label="Previous day">‹</Link>
          <h1>{head}</h1>
          <Link href={hrefFor(addDays(date, 1))} className="iconlink" aria-label="Next day">›</Link>
          {!isToday && <Link href="/" className="ml-6">Today</Link>}
        </div>
      </div>

      <nav className="strip" ref={stripRef} aria-label="Days">
        {window7.map((d) => (
          <Link key={d} href={hrefFor(d)} className={`${tripOn(data.trips, d) ? "trip " : ""}${goalOn(d) ? "goal" : ""} ${d === date ? "sel" : ""} ${d === today ? "istoday" : ""} ${d < today ? "past" : ""} ${trained(d) ? "done" : ""} k-${kindOf(d)}`} aria-current={d === date ? "date" : undefined}>
            <span className="d">{d === today ? "Today" : dow(d)}</span>
            <span className="dn">{parse(d).getDate()}</span>
            <span className="w">{tripOn(data.trips, d) ? "✈ " : ""}{caption(d)}</span>
          </Link>
        ))}
      </nav>

      {isToday && (
        <div className="stack">
          <TripBanner />
          <ProgramWeekBanner />
          <ProgramNudge />
          <ProgramAhead />
        </div>
      )}

      {tripOn(data.trips, date) && (
        <div className="note tripnote">✈ {tripOn(data.trips, date)!.place || "Trip"} ({gearLabel(tripOn(data.trips, date)!)}){date >= today ? " - ask the coach to adapt this day if it needs it." : ""}</div>
      )}

      <div className="two">
        <div className="stack">
          {goalProg && (
            <section className="card goalday" aria-label="Goal day">
              <div className="label">★ Goal day{date > today ? ` · ${Math.round((+parse(date) - +parse(today)) / 86400000)} days to go` : date === today ? " · today" : ""}</div>
              <div className="title">{goalProg.title}</div>
              {goalProg.goal && <div>{goalProg.goal}</div>}
              <div className="row"><Link href={`/plan/program/${goalProg.id}`}>See the program ›</Link>{date >= today && <button onClick={() => askCoach(`Let's plan ${head} - the day my "${goalProg.title}" program is aiming at.`)}>Plan the day with the coach</button>}</div>
            </section>
          )}
          {isToday && doneToday && (
            <section className={`card next ${trained(today) ? "done-today" : "rest-today"}`} aria-live="polite">
              <div className="label">{trained(today) ? "✓ Done today" : "Rest day"}</div>
              <div className="title">{todayEntries.map((e) => (e.kind === "rest" ? "Rest day" : e.what)).join(" + ")}</div>
              {todayEntries.length === 1 ? (
                <div className="feelrow"><FeelPill feel={todayEntries[0].feel} /><VertPill ft={todayEntries[0].vert_ft} /><Chip p={todayEntries[0].pain_during} />{todayEntries[0].notes ? <span className="note">{todayEntries[0].notes}</span> : null}<WatchLine entryId={todayEntries[0].id} /></div>
              ) : (
                <ul className="list">
                  {todayEntries.map((e) => (
                    <li key={e.id}>
                      <span><span className="entry-head"><strong>{e.kind === "rest" ? "Rest day" : e.what}</strong><VertPill ft={e.vert_ft} /></span><span className="meta feelrow"><FeelPill feel={e.feel} />{e.notes ? <span>{e.notes}</span> : null}<WatchLine entryId={e.id} /></span></span>
                      <span><Chip p={e.pain_during} /></span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="note">
                You&apos;re good for today.
                {next.type === "item" ? <> Up next {nextPlaced && nextPlaced !== addDays(today, 1) ? parse(nextPlaced).toLocaleDateString("en-US", { weekday: "long" }) : "tomorrow"}: <strong>{todayTitle}</strong>.</> : next.type === "complete" ? " That finishes the set." : ""}
              </div>
              {(next.type === "item" || next.type === "calm") && (
                <div className="row"><button onClick={doNext}>Do {first(todayTitle) || "the next one"} today anyway</button></div>
              )}
              {doneWorkouts.length > 0 && <WorkoutRundowns workouts={doneWorkouts} />}
              <CardFoot />
            </section>
          )}

          {isToday && !doneToday && (
            <section className="card next" aria-live="polite">
              {next.type === "calm" && (
                <>
                  <div className="label">Up next · calm-down</div>
                  <div className="title">{next.item.title}</div>
                  <div className="note">{next.item.note}</div>
                  {primary && checksFor(checks, primary.id)[0] && (
                    <div>Latest {primary.name} check: <Chip p={checksFor(checks, primary.id)[0].pain} /> <span className="note">({md(checksFor(checks, primary.id)[0].date)}) · need 3 or less to start</span></div>
                  )}
                  <div className="row"><button className="primary" onClick={doNext}>Done - log it</button></div>
                  <WorkoutRundowns workouts={todayWorkouts} />
                  <div className="cardfoot">
                    <button className="link" onClick={() => suggestCoach(changePills(next.item.title))}>Change this workout with the coach</button>
                    <button className="link" onClick={() => run(() => setPhase(sb, state, "build"), undefined, optPhase("build"))}>Everyday pain is 3/10 or less - start the plan</button>
                    <LogShortcuts inline />
                  </div>
                </>
              )}
              {next.type === "item" && waitDay && (
                <>
                  <div className="label">Today · nothing planned</div>
                  <div className="title">Free day</div>
                  <div className="note">Up next {parse(waitDay).toLocaleDateString("en-US", { weekday: "long" })}: <strong>{todayTitle}</strong>. Rest, or log anything you do.</div>
                  <div className="row"><button onClick={doNext}>Do {first(todayTitle) || "it"} today instead</button></div>
                  <LogShortcuts inline />
                </>
              )}
              {next.type === "item" && !waitDay && (
                <>
                  <div className="label">Up next · {next.item.day}{state.travel ? " · travel mode" : programTag}</div>
                  <div className="title">{todayTitle}</div>
                  <div className="note">{next.item.note}</div>
                  <div className="row">
                    <button className="primary" onClick={doNext}>Done - log it</button>
                    <button onClick={() => run(() => skipUpNext(sb, data))}>Skip</button>
                  </div>
                  <WorkoutRundowns workouts={todayWorkouts} />
                  <CardFoot title={todayTitle} />
                </>
              )}
              {next.type === "empty" && needsIntro(data.profile) && (
                <>
                  <div className="label">Welcome to Cairn</div>
                  <div className="title">Meet your coach</div>
                  <div className="note">A short chat so your plan fits you: what you love doing, what you don&apos;t, any injuries, your goals, your week, and your watch. Then the coach builds a program and your first week, ready to save.</div>
                  <div className="row"><button className="primary" onClick={() => askCoach("Hi! I'm new - let's do my intro interview.")}>Start the intro</button></div>
                  <LogShortcuts inline />
                </>
              )}
              {next.type === "empty" && !needsIntro(data.profile) && (
                <>
                  <div className="label">Up next</div>
                  <div className="title">No plan yet</div>
                  <div className="note">Tell the Cairn coach your goal, any pain, your equipment and how many days a week. It will suggest a week you can save.</div>
                  <div className="row"><button className="primary" onClick={() => askCoach("Help me build a weekly plan.")}>Build my plan with the coach</button></div>
                  <LogShortcuts inline />
                </>
              )}
              {next.type === "complete" && (
                <>
                  <div className="label">{state.travel ? "Travel set done" : "This week's plan done"}</div>
                  <div className="title">Nice work</div>
                  <div className="row"><button className="primary" onClick={() => run(() => startNextWeek(sb, state))}>{state.travel ? "Run the travel set again" : "Start next week"}</button></div>
                  <LogShortcuts inline />
                </>
              )}
            </section>
          )}

          {isPast && (
            <section className={`card next ${trained(date) ? "done-today" : "quiet"}`}>
              <div className={`label${trained(date) ? "" : " muted"}`}>{trained(date) ? "✓ " : ""}Done · {dow(date)} {md(date)}</div>
              {dayEntries.length ? (
                <>
                  <div className={`title${dayEntries.every((e) => e.kind === "rest") ? " muted" : ""}`}>{dayEntries.map((e) => e.what).join(" + ")}</div>
                  <ul className="list">
                    {dayEntries.map((e) => (
                      <li key={e.id}>
                        <span><span className="entry-head"><strong>{e.what}</strong><VertPill ft={e.vert_ft} /></span><span className="meta feelrow"><FeelPill feel={e.feel} />{e.notes ? <span>{e.notes}</span> : null}<WatchLine entryId={e.id} /></span></span>
                        <span><Chip p={e.pain_during} /><Chip p={e.pain_next_am} label="AM" /></span>
                      </li>
                    ))}
                  </ul>
                  {loggedWorkouts.length > 0 && <WorkoutRundowns workouts={loggedWorkouts} />}
                </>
              ) : (
                tracked(date) ? (
                  <>
                    <div className="title muted">Rest day</div>
                    <div className="note">Nothing logged, so it counts as a rest day. Did something? Add it below.</div>
                  </>
                ) : (
                  <>
                    <div className="title muted">Before tracking</div>
                    <div className="note">You hadn&apos;t started logging yet. You can still add something for this day.</div>
                  </>
                )
              )}
              {dayEntries.length > 0
                ? <div className="cardfoot"><button className="link" onClick={() => openLog({ whats: [defaultWorkoutName(data)], date })}>+ Log more</button></div>
                : <div className="row"><button className="primary" onClick={() => openLog({ whats: [defaultWorkoutName(data)], date })}>Log something for this day</button></div>}
            </section>
          )}

          {isFuture && !(goalProg && !plannedItem) && (
            <section className="card next quiet">
              {plannedItem ? (
                <>
                  <div className="label muted">Planned · {plannedItem.day}</div>
                  <div className="title">{plannedItem.title}</div>
                  <div className="note">{plannedItem.note}</div>
                  <div className="row"><button className="primary" disabled>Done - log it</button><button disabled>Skip</button></div>
                  <WorkoutRundowns workouts={itemWorkoutIds(plannedItem, workouts, log).map(wById)} />
                  <div className="cardfoot"><button className="link" onClick={() => suggestCoach(changePills(plannedItem.title))}>Change this with the coach</button></div>
                </>
              ) : (
                <>
                  <div className="label muted">Planned</div>
                  <div className="title">Nothing planned yet</div>
                  <div className="row"><button className="primary" onClick={() => askCoach(`Help me plan ${head}.`)}>Plan it with the coach</button></div>
                </>
              )}
            </section>
          )}

          {gl && <div className={`banner ${gl.tone}`}><strong>{gl.title}</strong><span>{gl.body}</span></div>}
        </div>

        <div className="stack">
          {afterTourHint && <div className="banner warn"><strong>Check in</strong><span>{afterTourHint}</span></div>}
          <QuickCheck date={date} disabled={isFuture} />
          {dayEntries.length > 0 && (
            <SectionCard title={isToday ? "Logged today" : "Logged"} aside="tap to edit or delete">
                <RecentList
                  log={dayEntries}
                  limit={20}
                  editingId={editingId}
                  setEditingId={setEditingId}
                  onSave={(id, patch) => run(() => updateEntry(sb, id, patch), "Couldn't save that. Try again.", optEntry(id, patch)).then((ok) => ok && setEditingId(null))}
          workouts={workouts}
                  onDelete={(id) => run(() => deleteEntry(sb, id), "Couldn't delete. Try again.", optEntryGone(id))}
                />
            </SectionCard>
          )}
          {isToday && <Recap />}
        </div>
      </div>
    </div>
  );
}
