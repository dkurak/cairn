"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { PageHeader, SectionCard, Tag } from "@/components/ui";
import { daysBetween, shortDate } from "@/lib/format";
import type { Progress } from "@/lib/people";

type Person = { id: string; name: string; email: string; role: string; joined: string; progress: Progress };

const ago = (d: string | null, today: string) => {
  if (!d) return "never";
  const n = daysBetween(d, today);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
};

/** Admin only: who's on Cairn and how far each person has got - signed in, coach, intro, plan, logging.
 *  Dates and counts only; /api/people checks the admin role on the server and never sends chats or notes. */
export default function PeoplePage() {
  const { data } = useApp();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [today, setToday] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    void (async () => {
      const r = await fetch("/api/people");
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return setErr(j.error ?? "Couldn't load people.");
      setPeople(j.people);
      setToday(j.today);
    })();
  }, []);

  if (data.profile.role !== "admin") return <div className="page"><PageHeader title="People" /><SectionCard title="People"><span className="note">Only the admin can see this.</span></SectionCard></div>;

  const others = people?.filter((p) => p.role !== "admin") ?? [];
  const me = people?.filter((p) => p.role === "admin") ?? [];
  return (
    <div className="page">
      <PageHeader title="People" back={<Link href="/account">‹ Profile</Link>} />
      {err && <span className="status" role="alert">{err}</span>}
      {!people && !err && <span className="note">Loading…</span>}
      {people && (
        <SectionCard title="How far everyone's got" aside={`${others.length} besides you`}>
          <span className="note">Each step from being added to logging regularly. Only dates and counts - what people tell their coach stays theirs. Add people and send sign-in links on your <Link href="/account">Profile</Link>.</span>
          {others.length === 0 && <span className="note">Nobody else yet.</span>}
        </SectionCard>
      )}
      {[...others, ...me].map((p) => <PersonCard key={p.id} p={p} today={today} />)}
    </div>
  );
}

function PersonCard({ p, today }: { p: Person; today: string }) {
  const g = p.progress;
  const done = g.steps.filter((s) => s.done).length;
  const allDone = done === g.steps.length;
  return (
    <SectionCard title={<>{p.name}{p.role === "admin" && <> <Tag>you</Tag></>}</>} aside={<Tag tone={allDone ? "good" : done <= 2 ? "warn" : undefined}>{g.stage}</Tag>}>
      <span className="meta">{p.email} · joined {shortDate(p.joined)} · last seen {ago(g.last_seen, today)}</span>
      <ul className="checks" aria-label={`${p.name}'s progress, ${done} of ${g.steps.length} steps`}>
        {g.steps.map((s) => (
          <li key={s.key} className={s.done ? "met" : ""}>
            <span className="box" aria-hidden="true">{s.done ? "✓" : ""}</span>
            <span>{s.label}<span className="sr-only">{s.done ? " - done" : " - not yet"}</span></span>
            <span className="meta">{s.when ? shortDate(s.when) : ""}</span>
          </li>
        ))}
      </ul>
      <div className="kpis">
        <Num label="Sessions, 7 days" v={g.sessions_7} />
        <Num label="Sessions, 30 days" v={g.sessions_30} />
        <Num label="Hip/pain checks, 30 days" v={g.checks_30} />
        <Num label="Days in the app, 14 days" v={g.days_open_14} />
      </div>
      <span className="note">{g.sessions_total} sessions logged in all.</span>
    </SectionCard>
  );
}

const Num = ({ label, v }: { label: string; v: number }) => (
  <div className="stack0"><span className="stat-value">{v}</span><span className="stat-label meta">{label}</span></div>
);
