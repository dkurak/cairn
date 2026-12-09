"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { StatTile } from "@/components/charts/Charts";
import FeelPill, { VertPill } from "@/components/FeelPill";
import { DayDots, SendLink, StatusTag, peoplePost } from "@/components/People";
import Rundown from "@/components/Rundown";
import { PageHeader, SectionCard, Tag } from "@/components/ui";
import { workoutSummary } from "@/components/WorkoutTile";
import { ago, shortDate } from "@/lib/format";
import type { PersonView, SharedWorkout } from "@/lib/people";
import type { Workout } from "@/lib/types";

/** Admin only: one person's training, read-only. The only things to change are the note for their coach and a sign-in link. */
export default function PersonPage() {
  const { id } = useParams<{ id: string }>();
  const { data, today } = useApp();
  const isAdmin = data.profile.role === "admin";
  const [view, setView] = useState<PersonView | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    setView(null); setErr("");
    fetch(`/api/people/${id}?today=${today}`)
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!live) return; if (r.ok) setView(j); else setErr(j.error ?? "Couldn't load them."); })
      .catch(() => live && setErr("Couldn't load them. Check your connection."));
    return () => { live = false; };
  }, [id, today, isAdmin]);

  const back = <Link href="/people">‹ People</Link>;
  if (!isAdmin || !view) return <div className="page"><PageHeader title="People" back={isAdmin ? back : undefined} /><span className="status" role="status">{isAdmin ? err || "Loading…" : "This page is for whoever runs Cairn."}</span></div>;
  const { person: p, plan, workouts } = view;
  const month = p.scores["4w"];
  const next = plan.find((i) => !i.done);
  const own = workouts.filter((w) => w.owner_id);
  const find = (ids: string[]) => ids.map((x) => workouts.find((w) => w.id === x)).filter((w): w is SharedWorkout => !!w);

  return (
    <div className="page">
      <PageHeader title={p.name} back={back}><Tag>View only</Tag></PageHeader>
      <SectionCard>
        <span className="row gap-6"><h2>{p.name}</h2><StatusTag p={p} />{!p.intro_done && p.status !== "invited" && <Tag>intro to do</Tag>}</span>
        <DayDots strip={p.strip} />
        <span className="muted small">{p.last_active ? `Here ${ago(p.last_active)} · ` : ""}joined {shortDate(p.joined)} · {p.email}</span>
      </SectionCard>
      <div className="kpis three">
        <StatTile label="Active days" value={`${month.days}`} sub="last 4 weeks" />
        <StatTile label="Streak" value={`${p.streak}`} sub={p.streak === 1 ? "week" : "weeks"} />
        <StatTile label="Variety" value={`${month.variety}`} sub="kinds, 4 weeks" />
      </div>
      <div className="two">
        <div className="stack">
          <SectionCard title={view.travel ? "Travel plan" : "This week's plan"} aside={plan.length ? `${plan.filter((i) => i.done && i.done !== "skipped").length} of ${plan.length} done` : undefined}>
            {view.program && <span><strong>{view.program.title}</strong><br /><span className="muted small">{view.program.position}</span></span>}
            {!plan.length && <span className="empty">No plan yet. The coach builds it with them.</span>}
            <ul className="list">
              {plan.map((i) => (
                <li key={i.key}>
                  <Fold
                    title={<><span className="muted">{i.day}</span> {i.title}</>}
                    tag={i.done === "skipped" ? <Tag>Skipped</Tag> : i.done ? <Tag tone="good">Done</Tag> : i === next ? <Tag tone="accent">Up next</Tag> : null}
                    workouts={find(i.workout_ids)}
                  />
                </li>
              ))}
            </ul>
          </SectionCard>
          <SectionCard title="Their own workouts" aside={own.length ? `${own.length}` : undefined}>
            {!own.length && <span className="empty">None yet. The coach makes these for them.</span>}
            <ul className="list">
              {own.map((w) => <li key={w.id}><Fold title={w.name} sub={w.description?.short ?? workoutSummary(w as Workout)} tag={<Tag>{w.category}</Tag>} workouts={[w]} single /></li>)}
            </ul>
          </SectionCard>
        </div>
        <div className="stack">
          <SectionCard title="Log" aside="last 30 days">
            {!view.log.length && <span className="empty">Nothing logged yet.</span>}
            <ul className="list">
              {view.log.map((e) => <li key={e.id}><span><span className="muted small">{shortDate(e.date)}</span> {e.what}</span><span className="row nowrap gap-6"><VertPill ft={e.vert_ft} /><FeelPill feel={e.feel} /></span></li>)}
            </ul>
          </SectionCard>
          {p.role !== "admin" && <Manage id={p.id} name={p.name} saved={view.coach_note} />}
        </div>
      </div>
    </div>
  );
}

/** A row that opens to the workout's sets. */
function Fold({ title, sub, tag, workouts, single }: { title: React.ReactNode; sub?: string; tag: React.ReactNode; workouts: SharedWorkout[]; single?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!workouts.length) return <span className="row between nowrap fold"><span>{title}</span>{tag}</span>;
  return (
    <div className="fold">
      <button type="button" className="rowbtn" aria-expanded={open} onClick={() => setOpen(!open)}><span className="stack0"><span>{title}</span>{sub && !open && <span className="wshort">{sub}</span>}</span>{tag}</button>
      {/* no description_version: the admin's app must not try to rewrite someone else's descriptions */}
      {open && workouts.map((w) => <Rundown key={w.id} workout={w as unknown as Workout} title={!single} />)}
    </div>
  );
}

function Manage({ id, name, saved }: { id: string; name: string; saved: string }) {
  const [note, setNote] = useState(saved);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  async function act(fn: () => Promise<void>) {
    setBusy(true); setMsg("");
    try { await fn(); } catch (e) { setMsg(e instanceof Error ? e.message : "Something went wrong."); }
    setBusy(false);
  }
  return (
    <SectionCard title="Steer and sign-in">
      <label htmlFor="cnote">Note for {name}&apos;s coach</label>
      <textarea id="cnote" className="textinput" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="row">
        <button disabled={busy} onClick={() => void act(async () => { await peoplePost({ action: "note", id, note }); setMsg("Saved."); })}>Save note</button>
        <button disabled={busy} onClick={() => void act(async () => { setLink((await peoplePost({ action: "link", id })).link); })}>Get a sign-in link</button>
      </div>
      {msg && <span className="status" role="status">{msg}</span>}
      {link && <SendLink key={link} who={name} url={link} onDone={() => setLink("")} />}
    </SectionCard>
  );
}
